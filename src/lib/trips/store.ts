import 'server-only';
import { readTripState } from '@/lib/agent/orchestrator';
import { tripBooking } from '@/lib/booking/links';
import { fromGoogle, getGooglePlace, isGooglePlacesConfigured } from '@/lib/places/google';
import { readPlan, type TripPlan } from '@/lib/agent/plan';
import type { Place } from '@/lib/places/types';
import { gaugeLimit } from '@/lib/billing/gauge';
import { createAdminClient } from '@/lib/supabase/admin';
import type { SavedChatMessage, SharedTrip, SharedTripSaveResponse, TripLoadResponse, TripPlacesResponse, TripState, TripSummary } from '@/lib/types';
import { googlePlaceIds, placeCount, readPlanToSave, readSavedChat, toSavedState } from './saved';
import { copiedChat, copiedState, newShareSlug, shareTitle } from './share';

/**
 * 내 여행 목록·일정 저장·다시 열기(WBS 5.1). 일정·대화 칸은 서버(비밀 키)만 쓰고, 언제나 user_id로 본인 여행만 다룹니다.
 * 규칙은 docs/plan.md "일정 저장과 다시 열기".
 */

const LIST_LIMIT = 50;
/** 다시 열 때 구글 상세를 한 번에 부르는 수 */
const FETCH_AT_ONCE = 6;

type TripRow = {
  id: string;
  title: string;
  destinations: unknown;
  is_domestic: boolean | null;
  start_date: string | null;
  end_date: string | null;
  travelers: number | null;
  plan: unknown;
  conditions: unknown;
  state: unknown;
  chat: unknown;
  gauge_used_krw: unknown;
  gauge_limit_krw: unknown;
  share_slug: string | null;
  status?: string;
  created_at: string;
};

/**
 * 내 여행, 만든 순서 최신부터: 일정이 있는 여행 + 일정 전 대화 중인 여행(draft). 지운 여행은 뺌.
 * 일정 없는 ready 행(대화 저장(5.1)·첫 차례 여행 만들기 전에 일정 단계가 만든 빈 행)은 열어도 빈 대화라 보이지 않음
 */
export async function listTrips(userId: string): Promise<TripSummary[]> {
  const { data, error } = await createAdminClient()
    .from('trips')
    .select('id, title, destinations, is_domestic, start_date, end_date, travelers, plan, share_slug, created_at')
    .eq('user_id', userId)
    .or('plan.not.is.null,status.eq.draft')
    .neq('status', 'archived')
    .order('created_at', { ascending: false })
    .limit(LIST_LIMIT);
  if (error) throw error;
  return (data as TripRow[]).map((r) => ({
    id: r.id,
    title: r.title,
    destinations: Array.isArray(r.destinations) ? r.destinations.filter((x): x is string => typeof x === 'string') : [],
    isDomestic: r.is_domestic,
    startDate: r.start_date,
    endDate: r.end_date,
    travelers: r.travelers,
    places: placeCount(r.plan),
    shared: Boolean(r.share_slug),
    createdAt: r.created_at,
  }));
}

/**
 * 지금 대화 상태와 대화 글을 저장. 일정 전(대화 중)에도 저장하고, 일정은 planned일 때만 덮음(없을 땐 저장된 일정을 지우지 않음).
 * 일정이 들어 있는데 읽을 수 없으면 false(→ 400). 여행 행이 없거나 남의 여행이면 null(→ 404).
 */
export async function saveTrip(userId: string, tripId: string, rawState: unknown, rawChat: unknown): Promise<{ savedAt: string } | null | false> {
  const state = readTripState(rawState);
  const domestic = state.conditions.destination?.isDomestic ?? true;
  const planned = state.phase === 'planned';
  const plan = planned ? readPlanToSave((rawState as { plan?: unknown } | null)?.plan, domestic) : null;
  if (planned && !plan) return false;
  const chat: SavedChatMessage[] = readSavedChat(rawChat);
  const c = state.conditions;
  const { data, error } = await createAdminClient()
    .from('trips')
    .update({
      ...(plan ? { plan, status: 'ready' } : {}),
      state: toSavedState(state),
      chat,
      conditions: c,
      // 대화로 여행지·날짜·인원이 바뀌었을 수 있어 목록 칸도 맞춤
      ...(c.destination ? { title: `${c.destination.city} 여행`, destinations: [c.destination.city], is_domestic: c.destination.isDomestic } : {}),
      start_date: c.startDate,
      end_date: c.endDate,
      travelers: c.travelers,
    })
    .eq('id', tripId)
    .eq('user_id', userId)
    // 지운 여행은 다시 살리지 않음(다른 창에 열려 있던 화면이 저장해도)
    .neq('status', 'archived')
    .select('updated_at')
    .maybeSingle();
  if (error) throw error;
  return data ? { savedAt: data.updated_at as string } : null;
}

/**
 * 저장한 여행 다시 열기. 구글은 부르지 않고 저장된 그대로(구글 장소는 이름이 빈 채로) 돌려줌.
 * 구글 장소 내용은 화면이 일정 카드를 처음 열 때(또는 수정 말을 보내기 전) tripPlaces로 받음. 없거나 남의 여행이면 null
 */
export async function loadTrip(userId: string, tripId: string): Promise<TripLoadResponse | null> {
  const row = await readRow(userId, tripId, 'id, title, plan, state, chat, status, gauge_used_krw, gauge_limit_krw');
  if (!row || row.status === 'archived') return null;
  const used = Number(row.gauge_used_krw);
  const limit = Number(row.gauge_limit_krw);
  const gauge = row.gauge_limit_krw != null && Number.isFinite(used) && Number.isFinite(limit) ? { used, limit } : null;
  const state = savedState(row, gauge);
  return state ? { title: row.title, state, chat: readSavedChat(row.chat) } : null;
}

/**
 * 저장된 행 → 대화 상태. readPlan이 버리는 날씨는 저장된 값을 그대로 이어 쓰고, 예약 링크는 새로 만듦.
 * 일정이 없으면(일정 전 대화) 저장된 단계 그대로. 일정이 있으면 planned로(처음부터 다시 짜다 멈췄어도 지난 일정을 보여 줌)
 */
function savedState(row: Pick<TripRow, 'id' | 'plan' | 'state'>, gauge: TripState['gauge']): TripState | null {
  const saved = row.state && typeof row.state === 'object' ? row.state : {};
  if (!row.plan) return readTripState({ ...saved, plan: null, tripId: row.id, gauge });
  const base: TripState = readTripState({ ...saved, phase: 'planned', plan: row.plan, tripId: row.id, gauge });
  if (!base.plan) return null;
  const weather = (row.plan as Pick<TripPlan, 'weather'>).weather;
  const booking = tripBooking(base.conditions, base.plan.lodging?.area ?? null);
  return { ...base, plan: { ...base.plan, ...(weather ? { weather } : {}), booking } };
}

/**
 * 저장한 여행의 구글 장소 상세를 새로 받음(Place Details, 영업시간까지, 1곳에 1회).
 * 화면이 달라는 ID 중 그 여행 일정에 저장된 구글 장소만 받습니다(아무 장소나 대신 불러 주지 않게). 남의 여행이면 null.
 * 비용 줄이기는 ENG-113
 */
export async function tripPlaces(userId: string, tripId: string, wanted: string[]): Promise<TripPlacesResponse | null> {
  const row = await readRow(userId, tripId, 'id, plan, conditions');
  return row?.plan ? fetchPlanPlaces(row, wanted) : null;
}

/** 그 일정에 저장된 구글 장소만 상세를 받음(아무 장소나 대신 불러 주지 않게). 못 받은 ID는 failed */
async function fetchPlanPlaces(row: Pick<TripRow, 'plan' | 'conditions'>, wanted: string[]): Promise<TripPlacesResponse | null> {
  const plan = readPlan(row.plan);
  if (!plan) return null;
  const city = (row.conditions as { destination?: { city?: string } } | null)?.destination?.city ?? null;
  const allowed = new Set(googlePlaceIds(plan));
  const ids = [...new Set(wanted)].filter((id) => allowed.has(id));
  if (!ids.length || !isGooglePlacesConfigured()) return { places: [], failed: ids };
  const places: Place[] = [];
  const failed: string[] = [];
  for (let i = 0; i < ids.length; i += FETCH_AT_ONCE) {
    const got = await Promise.allSettled(ids.slice(i, i + FETCH_AT_ONCE).map((id) => getGooglePlace(id, 'full')));
    got.forEach((r, j) => {
      if (r.status === 'fulfilled') places.push(fromGoogle(r.value, city));
      else {
        failed.push(ids[i + j]);
        console.warn('[trips] 구글 장소 다시 받기 실패', ids[i + j], String(r.reason));
      }
    });
  }
  return { places, failed };
}

// ── 공유 링크(5.2, docs/plan.md "공유 링크") ──────────────────────

/**
 * 공유 켜기. 이미 공유 중이면 같은 주소 글자를 돌려줌(링크가 바뀌지 않게).
 * 일정이 없거나 지운 여행·남의 여행이면 null(→ 404)
 */
export async function shareTrip(userId: string, tripId: string): Promise<string | null> {
  const db = createAdminClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row, error } = await db.from('trips').select('share_slug, plan, status').eq('id', tripId).eq('user_id', userId).maybeSingle();
    if (error) throw error;
    if (!row?.plan || row.status === 'archived') return null;
    if (row.share_slug) return row.share_slug as string;
    const slug = newShareSlug();
    const { data, error: upError } = await db
      .from('trips')
      .update({ share_slug: slug, shared_at: new Date().toISOString() })
      .eq('id', tripId)
      .eq('user_id', userId)
      // 다른 창이 먼저 켰으면 덮지 않고 다시 읽음
      .is('share_slug', null)
      .neq('status', 'archived')
      .select('share_slug')
      .maybeSingle();
    // 23505: 주소 글자가 겹침(거의 없음) → 새 글자로 다시
    if (upError && upError.code !== '23505') throw upError;
    if (data?.share_slug) return data.share_slug as string;
  }
  throw new Error('공유 주소를 만들지 못했어요');
}

/** 공유 끄기. 그 주소는 더는 열리지 않고, 다시 켜면 새 주소가 생김. 없거나 남의 여행이면 false */
export async function unshareTrip(userId: string, tripId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from('trips')
    .update({ share_slug: null, shared_at: null })
    .eq('id', tripId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

/**
 * 공유받은 여행(로그인 없이). 일정과 목록 칸만 주고 대화·조건 전체는 주지 않음.
 * 구글은 부르지 않음(카톡 미리보기 봇이 열어도 비용 0). 공유를 끈 주소·지운 여행이면 null
 */
export async function loadSharedTrip(slug: string): Promise<SharedTrip | null> {
  const row = await readShared(slug, 'id, plan, state, start_date, end_date, travelers, is_domestic');
  if (!row?.plan) return null;
  const state = savedState(row, null);
  if (!state?.plan) return null;
  const c = state.conditions;
  const city = c.destination?.city ?? null;
  const startDate = c.startDate ?? row.start_date;
  const endDate = c.endDate ?? row.end_date;
  return {
    title: shareTitle({ city, startDate, endDate }),
    city,
    isDomestic: c.destination?.isDomestic ?? row.is_domestic,
    startDate,
    endDate,
    travelers: c.travelers ?? row.travelers,
    plan: state.plan,
  };
}

/** 공유받은 여행의 구글 장소 상세(보는 사람 화면이 부름). 그 일정에 있는 장소만 */
export async function sharedTripPlaces(slug: string, wanted: string[]): Promise<TripPlacesResponse | null> {
  const row = await readShared(slug, 'id, plan, conditions');
  return row?.plan ? fetchPlanPlaces(row, wanted) : null;
}

/**
 * 공유받은 일정을 내 여행에 담기(5.3, docs/plan.md "내 여행에 담기").
 * 저장된 일정(구글 장소는 이미 ID·좌표만)과 조건·뼈대를 새 여행 행으로 복사하고 무료 수정 게이지를 새로 채웁니다.
 * 원본의 대화 글·영상은 가져오지 않습니다. 본인 여행이면 복사하지 않고 그 여행을, 이미 담았으면(지우지 않은) 그 여행을 돌려줌.
 * 공유를 끈 주소·지운 여행·일정 없는 여행이면 null(→ 404)
 */
export async function saveSharedTrip(userId: string, slug: string): Promise<SharedTripSaveResponse | null> {
  const db = createAdminClient();
  const { data, error } = await db
    .from('trips')
    .select('id, user_id, plan, state, conditions')
    .eq('share_slug', slug)
    .neq('status', 'archived')
    .maybeSingle();
  if (error) throw error;
  const row = data as (Pick<TripRow, 'id' | 'plan' | 'state' | 'conditions'> & { user_id: string }) | null;
  if (!row?.plan) return null;
  if (row.user_id === userId) return { tripId: row.id, copied: false };
  const existing = await findCopy(userId, row.id);
  if (existing) return { tripId: existing, copied: false };

  const state = savedState({ id: row.id, plan: row.plan, state: row.state }, null);
  if (!state?.plan) return null;
  const c = state.conditions;
  const domestic = c.destination?.isDomestic ?? true;
  const { data: made, error: insertError } = await db
    .from('trips')
    .insert({
      user_id: userId,
      title: c.destination ? `${c.destination.city} 여행` : '공유받은 여행',
      destinations: c.destination ? [c.destination.city] : [],
      is_domestic: domestic,
      start_date: c.startDate,
      end_date: c.endDate,
      travelers: c.travelers,
      conditions: c,
      // 저장된 그대로(날씨 포함, 구글 장소는 ID·좌표만). 예약 링크는 열 때 새로 만듦
      plan: row.plan,
      state: copiedState(state),
      chat: copiedChat(),
      status: 'ready',
      plan_type: 'free',
      gauge_limit_krw: gaugeLimit('free', domestic),
      copied_from: row.id,
    })
    .select('id')
    .single();
  // 23505: 같은 순간 다른 요청(두 번 누름)이 먼저 담음 → 그 여행
  if (insertError?.code === '23505') {
    const raced = await findCopy(userId, row.id);
    if (raced) return { tripId: raced, copied: false };
  }
  if (insertError) throw insertError;
  return { tripId: made.id as string, copied: true };
}

async function findCopy(userId: string, sourceId: string): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from('trips')
    .select('id')
    .eq('user_id', userId)
    .eq('copied_from', sourceId)
    .neq('status', 'archived')
    .maybeSingle();
  if (error) throw error;
  return (data?.id as string | undefined) ?? null;
}

async function readShared(slug: string, columns: string): Promise<TripRow | null> {
  const { data, error } = await createAdminClient().from('trips').select(columns).eq('share_slug', slug).neq('status', 'archived').maybeSingle();
  if (error) throw error;
  return data as unknown as TripRow | null;
}

/**
 * 여행 지우기. 개인정보처리방침의 보유 기간("여행 대화·조건·일정: 여행을 지우거나 탈퇴할 때까지")대로
 * 대화·조건·일정·여행지·날짜·인원·공유 주소를 모두 지우고 status를 archived로 둡니다.
 * 빈 행(만든 날·상품·게이지)만 남기는 건 무료 여행 횟수(6.1)·환불 조건(6.4) 계산이 지운 여행도 세야 해서입니다.
 * 이 여행에 남은 옛 대화 줄(trip_messages)도 지웁니다. 없거나 남의 여행·이미 지운 여행이면 false
 */
export async function deleteTrip(userId: string, tripId: string): Promise<boolean> {
  const db = createAdminClient();
  const { data, error } = await db
    .from('trips')
    .update({
      title: '지운 여행',
      destinations: [],
      start_date: null,
      end_date: null,
      travelers: null,
      conditions: {},
      plan: null,
      state: null,
      chat: [],
      share_slug: null,
      shared_at: null,
      status: 'archived',
    })
    .eq('id', tripId)
    .eq('user_id', userId)
    .neq('status', 'archived')
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) return false;
  const { error: msgError } = await db.from('trip_messages').delete().eq('trip_id', tripId);
  if (msgError) throw msgError;
  return true;
}

async function readRow(userId: string, tripId: string, columns: string): Promise<TripRow | null> {
  const { data, error } = await createAdminClient().from('trips').select(columns).eq('id', tripId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data as unknown as TripRow | null;
}
