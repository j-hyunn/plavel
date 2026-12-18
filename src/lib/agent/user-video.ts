import 'server-only';
import { extractPlacesFromYoutube, GeminiError, timestampToSeconds, type ExtractedPlace } from '@/lib/collect/gemini';
import { isSupabaseConfigured, serverEnv } from '@/lib/env';
import { cityInfo, type CityInfo } from '@/lib/places/cities';
import { distanceM } from '@/lib/places/geo';
import { fromPlaceRow, type PlaceRow } from '@/lib/places/db';
import { findDomesticPlace, findOverseasPlace, prepareInput, type Searchers } from '@/lib/places/find';
import { fromGoogle, isGooglePlacesConfigured, searchGooglePlaces } from '@/lib/places/google';
import { fromKakao, isKakaoLocalConfigured, searchKakaoPlaces } from '@/lib/places/kakao';
import { normalizeName } from '@/lib/places/match';
import type { Place, PlaceCategory } from '@/lib/places/types';
import { PLACE_CATEGORIES } from '@/lib/places/types';
import { logAiRows } from '@/lib/billing/ai-log';
import { createAdminClient } from '@/lib/supabase/admin';
import type { TripConditions } from './conditions';
import { SKIP_CATEGORIES, videoNotes, type RawCandidate, type TripPlan } from './plan';
import type { VideoSummary } from '@/lib/types/agent';

/**
 * 사용자가 대화에 붙여 넣은 유튜브 영상 → 일정 후보.
 * 1. 이미 읽은 영상(수집 영상이거나 전에 누가 넣은 영상)은 DB의 결과를 그대로(Gemini 0원)
 *    - 수집 영상이고 장소 연결(2.6)까지 끝났으면 연결된 장소를 바로 씀
 * 2. 처음 보는 영상은 Gemini로 장소·순서를 뽑고 videos 표에 저장(다시 안 읽음). 영상 속 장소(video_places)는 만들지 않아서
 *    다른 사람 일정의 공용 유튜브 후보에는 섞이지 않습니다.
 * 3. 뽑은 이름을 이번 여행 도시 안의 실제 장소와 맞춤(지어낸 장소 0 규칙 그대로, 못 찾은 곳은 버림)
 *    - 같은 도시 수집 영상에서 같은 이름을 이미 연결해 뒀으면 그것(무료)
 *    - 국내는 카카오(무료) 최대 15곳, 해외는 구글 Text Search Enterprise(1회 약 46원, 영업시간까지) 최대 GOOGLE_MAX곳(확신 높은 곳부터)
 *    - 동네·행정구역·리조트 같은 '기타' 분류는 버림(공용 유튜브 후보와 같은 규칙)
 * 다른 도시 영상이면 맞는 장소가 없어 0곳이 되고, Gemini가 읽은 도시 이름을 otherCity로 알려 줍니다.
 */

const DOMESTIC_MAX = 15;
const GOOGLE_MAX = 3;
const GEMINI_TIMEOUT_MS = 60_000;

export type UserVideoResult = {
  videoIds: string[];
  candidates: RawCandidate[];
  /** 영상에서 뽑은 장소 수(숙소·교통 등 일정에 안 넣는 것 빼고) */
  extracted: number;
  /** 이번 여행지에서 실제 장소로 찾은 수 */
  matched: number;
  /** 영상이 다른 도시를 다루는 것 같을 때 그 도시 이름 */
  otherCity: string | null;
  /** 읽지 못한 이유(키 없음·비공개·너무 김 등). 일부만 실패하면 첫 이유 */
  error: 'no_key' | 'unreadable' | 'busy' | null;
  /** 원가 계산용(이미 읽은 영상이면 0) */
  cost: { geminiInputTokens: number; geminiOutputTokens: number; googleSearches: number; kakaoSearches: number };
};

type StoredVideo = { id: string; status: string; extracted: { city?: string; places?: ExtractedPlace[] } | null };

const asCategory = (c: string | null | undefined): PlaceCategory | null =>
  (PLACE_CATEGORIES as readonly string[]).includes(c ?? '') ? (c as PlaceCategory) : null;

function searchersFor(cityName: string, counter: UserVideoResult['cost'], last: { google: Place[] }): Searchers {
  return {
    kakao: async (q, o) => {
      counter.kakaoSearches++;
      return (await searchKakaoPlaces(q, { categoryGroupCode: o.categoryGroupCode, size: 15 })).documents.map((d) => fromKakao(d, cityName));
    },
    google: async (q, o) => {
      counter.googleSearches++;
      // full(Enterprise): 평점·영업시간까지 받아 일정에서 영업시간 확인이 됨(1회 약 46원)
      last.google = (await searchGooglePlaces(q, { near: o.near, radiusM: o.radiusM, pageSize: 10, fields: 'full' })).map((p) => fromGoogle(p, cityName));
      return last.google;
    },
  };
}

/** who: AI 호출 기록(ai_calls)에 남길 사용자·여행 */
export async function userVideoCandidates(videoIds: string[], c: TripConditions, who: { userId?: string | null; tripId?: string | null } = {}): Promise<UserVideoResult> {
  const cityName = c.destination?.city ?? '';
  const city: CityInfo | undefined = cityInfo(cityName);
  const domestic = c.destination?.isDomestic ?? true;
  const result: UserVideoResult = {
    videoIds,
    candidates: [],
    extracted: 0,
    matched: 0,
    otherCity: null,
    error: null,
    cost: { geminiInputTokens: 0, geminiOutputTokens: 0, googleSearches: 0, kakaoSearches: 0 },
  };
  if (!videoIds.length || !cityName) return result;
  const db = isSupabaseConfigured() && serverEnv().supabaseSecretKey ? createAdminClient() : null;
  const env = serverEnv();

  // 1. 이미 연결까지 끝난 수집 영상의 장소
  const linkedPlaces = new Map<string, RawCandidate[]>();
  const stored = new Map<string, StoredVideo>();
  if (db) {
    const [{ data: vids }, { data: vps }] = await Promise.all([
      db.from('videos').select('id, status, extracted').in('id', videoIds),
      db
        .from('video_places')
        .select('video_id, place_order, timestamp_seconds, note, tip, places!inner(id, provider, provider_place_id, name, name_local, category, address, city, lat, lng, phone, url, opening_hours, extra, hidden, hours_checked_at)')
        .in('video_id', videoIds)
        .eq('match_status', 'matched')
        .eq('places.city', cityName)
        .eq('places.hidden', false)
        .not('places.lat', 'is', null)
        .order('place_order'),
    ]);
    for (const v of (vids ?? []) as StoredVideo[]) stored.set(v.id, v);
    for (const r of (vps ?? []) as unknown as Array<{ video_id: string; timestamp_seconds: number | null; note: string | null; tip: string | null; places: PlaceRow & { hours_checked_at?: string | null } }>) {
      const place = fromPlaceRow(r.places, domestic);
      if (!place) continue;
      const list = linkedPlaces.get(r.video_id) ?? [];
      list.push({
        place,
        source: 'youtube',
        mustVisit: null,
        youtube: { mentions: 1, videoId: r.video_id, timestampSeconds: r.timestamp_seconds, ...videoNotes(r.note ? [r.note] : [], r.tip ? [r.tip] : []), userVideo: true },
        hoursChecked: Boolean(r.places.hours_checked_at) || Boolean(r.places.opening_hours),
      });
      linkedPlaces.set(r.video_id, list);
    }
  }

  const last = { google: [] as Place[] };
  const search = searchersFor(cityName, result.cost, last);
  const canSearch = domestic ? isKakaoLocalConfigured() : isGooglePlacesConfigured();

  for (const id of videoIds) {
    // 수집 영상이고 이 도시 장소가 연결돼 있으면 그대로
    const linked = linkedPlaces.get(id);
    if (linked?.length) {
      result.candidates.push(...linked);
      result.extracted += linked.length;
      result.matched += linked.length;
      continue;
    }

    // 2. 영상 속 장소 이름: 저장된 결과 → 없으면 Gemini
    let extraction = stored.get(id)?.extracted ?? null;
    if (!extraction?.places) {
      if (!env.geminiApiKey) {
        result.error ??= 'no_key';
        continue;
      }
      const started = Date.now();
      const call = { provider: 'gemini' as const, model: env.geminiModel, purpose: 'user_video' as const, userId: who.userId, tripId: who.tripId };
      try {
        const r = await extractPlacesFromYoutube(id, { apiKey: env.geminiApiKey, model: env.geminiModel, timeoutMs: GEMINI_TIMEOUT_MS });
        extraction = r.data;
        result.cost.geminiInputTokens += r.inputTokens ?? 0;
        result.cost.geminiOutputTokens += r.outputTokens ?? 0;
        // 영상 줄이 있어야 기록에 video_id를 붙일 수 있음(외래 키)
        let saved = stored.has(id);
        if (db && !stored.has(id)) {
          // 다시 안 읽게 저장. 장소 줄(video_places)은 만들지 않음(공용 후보에 섞이지 않게)
          const { error } = await db.from('videos').insert({
            id,
            title: '사용자가 넣은 영상',
            // 유튜브 Data API로 받은 값이 없음 → 30일 다시 받기 대상 아님(refresh.ts)
            api_fetched_at: null,
            status: 'done',
            extracted: r.data,
            model: env.geminiModel,
            input_tokens: r.inputTokens,
            output_tokens: r.outputTokens,
            processed_at: new Date().toISOString(),
          });
          if (error && error.code !== '23505') console.warn('[user-video] 영상 저장 실패', error.message);
          saved = !error || error.code === '23505';
        }
        await logAiRows([{ ...call, videoId: saved ? id : null, inputTokens: r.inputTokens, outputTokens: r.outputTokens, durationMs: Date.now() - started }]);
      } catch (e) {
        console.warn('[user-video] 영상 읽기 실패', id, String(e));
        await logAiRows([{ ...call, videoId: stored.has(id) ? id : null, durationMs: Date.now() - started, ok: false, error: String(e instanceof Error ? e.message : e) }]);
        result.error ??= e instanceof GeminiError && (e.kind === 'busy' || e.kind === 'rate') ? 'busy' : 'unreadable';
        continue;
      }
    }

    const places = (extraction.places ?? [])
      .filter((p) => p?.name_ko && asCategory(p.category) !== '기타' && !SKIP_CATEGORIES.includes(asCategory(p.category) ?? '기타') && p.confidence !== 'low')
      // 검색 횟수가 모자라면 확신 높은 곳부터(같으면 영상 순서)
      .sort((a, b) => (a.confidence === 'high' ? 0 : 1) - (b.confidence === 'high' ? 0 : 1) || a.order - b.order);
    result.extracted += places.length;
    if (!canSearch) continue;

    // 3. 실제 장소와 맞추기: 같은 도시에서 이미 연결된 같은 이름 → 검색
    const reused = db ? await reuseLinked(db, cityName, places.map((p) => p.name_ko), domestic) : new Map<string, Place>();
    let lookups = 0;
    const found: RawCandidate[] = [];
    for (const p of places) {
      const toCandidate = (place: Place, hoursChecked = false): RawCandidate => ({
        place,
        source: 'youtube',
        mustVisit: null,
        youtube: { mentions: 1, videoId: id, timestampSeconds: timestampToSeconds(p.timestamp), ...videoNotes(p.note ? [p.note] : [], p.tip ? [p.tip] : []), userVideo: true },
        hoursChecked,
      });
      const hit = reused.get(normalizeName(p.name_ko));
      if (hit?.category === '기타') continue;
      if (hit) {
        found.push(toCandidate(hit, Boolean(hit.openingHours)));
        continue;
      }
      if (lookups >= (domestic ? DOMESTIC_MAX : GOOGLE_MAX)) continue;
      const prepared = prepareInput({ nameKo: p.name_ko, nameLocal: p.name_local, category: asCategory(p.category) }, city);
      if ('skip' in prepared) continue;
      lookups++;
      try {
        last.google = [];
        const r = domestic ? await findDomesticPlace(prepared.input, city, search) : await findOverseasPlace(prepared.input, city, search);
        // 해외: 구글이 한국어·영어 이름으로 돌려줘 현지 이름("古座間味ビーチ" ↔ "Furuzamami Beach")과 글자 비교가 안 맞는 일이 잦음.
        // 현지 이름 그대로 도시 근처를 찾은 맨 위 결과가 도시 안이고 분류도 같으면 그곳으로 봄
        const top = !r.ok && !domestic ? topInCity(last.google, city, asCategory(p.category)) : null;
        const place = r.ok ? r.place : top;
        if (place && place.category !== '기타' && !SKIP_CATEGORIES.includes(place.category)) found.push(toCandidate(place, Boolean(place.openingHours)));
      } catch (e) {
        console.warn('[user-video] 장소 찾기 실패', p.name_ko, String(e));
      }
    }
    result.candidates.push(...found);
    result.matched += found.length;
    const videoCity = extraction.city?.trim();
    if (!found.length && videoCity && !videoCity.includes(cityName) && !cityName.includes(videoCity)) result.otherCity ??= videoCity;
  }
  return result;
}

/** 도시 안 맨 위 검색 결과가 영상 속 분류와 같으면 그곳 */
function topInCity(results: Place[], city: CityInfo | undefined, category: PlaceCategory | null): Place | null {
  const first = results.find((p) => !city || distanceM(p.location, city.center) <= city.radiusKm * 1000);
  return first && category && first.category === category ? first : null;
}

/** 같은 도시 수집 영상에서 같은 이름으로 이미 연결해 둔 장소(이름 → 장소) */
async function reuseLinked(db: ReturnType<typeof createAdminClient>, cityName: string, names: string[], domestic: boolean) {
  const out = new Map<string, Place>();
  if (!names.length) return out;
  const { data, error } = await db
    .from('video_places')
    .select('name_ko, places!inner(id, provider, provider_place_id, name, name_local, category, address, city, lat, lng, phone, url, opening_hours, extra, hidden, hours_checked_at)')
    .in('name_ko', names.slice(0, 100))
    .eq('match_status', 'matched')
    .eq('places.city', cityName)
    .eq('places.hidden', false)
    .not('places.lat', 'is', null)
    .limit(300);
  if (error) {
    console.warn('[user-video] 연결 재사용 실패', error.message);
    return out;
  }
  for (const r of (data ?? []) as unknown as Array<{ name_ko: string; places: PlaceRow }>) {
    const place = fromPlaceRow(r.places, domestic);
    if (place) out.set(normalizeName(r.name_ko), place);
  }
  return out;
}

/** 화면에 돌려줄 요약(일정에 들어간 수 포함) */
export function videoSummary(r: UserVideoResult, plan: TripPlan | null): VideoSummary {
  const ids = new Set(r.videoIds);
  const used = plan ? plan.days.flatMap((d) => d.items).filter((it) => it.youtube?.userVideo && ids.has(it.youtube.videoId)).length : 0;
  return { videoIds: r.videoIds, extracted: r.extracted, matched: r.matched, used, otherCity: r.otherCity, error: r.error };
}

/** 영상에서 찾은 곳이 없을 때 사용자에게 할 말 */
export function videoFailText(r: UserVideoResult, cityName: string): string {
  if (r.error === 'no_key') return '지금은 영상을 읽을 수 없어요. 영상 속 가고 싶은 곳 이름을 적어 주시면 넣어 볼게요.';
  if (r.error === 'busy') return '영상을 읽는 곳이 잠시 붐벼요. 조금 뒤 다시 보내 주세요.';
  if (r.error === 'unreadable' && !r.extracted) return '이 영상은 읽을 수 없었어요(비공개이거나 너무 긴 영상일 수 있어요). 가고 싶은 곳 이름을 적어 주셔도 돼요.';
  if (r.otherCity) return `이 영상은 ${r.otherCity} 영상 같아요. ${cityName}에서 같은 곳을 찾지 못해서 일정은 그대로 두었어요.`;
  if (!r.extracted) return '영상에서 들를 만한 장소를 찾지 못했어요. 일정은 그대로 두었어요.';
  return `영상 속 장소 ${r.extracted}곳을 ${cityName}에서 찾지 못해서 일정은 그대로 두었어요.`;
}
