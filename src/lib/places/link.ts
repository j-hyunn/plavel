import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { CITIES, cityInfo, type CityInfo } from './cities';
import { toPlaceRow, type PlaceRow } from './db';
import { findDomesticByGoogle, findDomesticPlace, findOverseasPlace, prepareInput, sameStoredPlace, type FindResult, type Searchers } from './find';
import { fromGoogle, isGooglePlacesConfigured, searchGooglePlaces } from './google';
import { fromKakao, isKakaoLocalConfigured, searchKakaoPlaces } from './kakao';
import { normalizeName } from './match';
import { isTourApiConfigured, lookupDomesticHours } from './tour-api';
import type { Place, PlaceCategory } from './types';
import { PLACE_CATEGORIES } from './types';

/**
 * 매일 영상 속 장소 연결 (WBS 2.6) + 국내 장소 영업시간 붙이기 (2.4)
 * 수집(01~12시)이 끝난 뒤 13~16시 매시 한 묶음씩 돌고, 남은 장소는 다음 예약 실행이 이어 갑니다.
 * 같은 도시 같은 이름은 한 번만 찾고(이미 연결된 것 재사용), 무료 한도 안에서 멈춥니다.
 */
const STEP_BUDGET_MS = 200_000;
const BATCH = 40;
const MAX_ATTEMPTS = 3;
/** 구글 Text Search Pro 월 5천 회 무료 → 하루 150회 */
const GOOGLE_DAILY = () => intEnv('LINK_GOOGLE_DAILY_LIMIT', 150);
/** TourAPI 개발 계정 하루 1,000회(장소 하나에 2회) → 장소 400곳 */
const TOUR_DAILY = () => intEnv('TOUR_DAILY_PLACES_LIMIT', 400);
/** 영업시간은 30일마다 다시 확인 */
const HOURS_REFRESH_DAYS = 30;

export type LinkStepResult = {
  matched: number;
  reused: number;
  unmatched: number;
  /** 연결 대상이 아니라 제외(일반 명칭·다른 지역) */
  skipped: number;
  errors: number;
  hoursChecked: number;
  hoursFound: number;
  googleCalls: number;
  kakaoCalls: number;
  more: boolean;
  stopReason?: string;
};

type Row = {
  id: number;
  name_ko: string;
  name_local: string | null;
  category: string | null;
  match_attempts: number;
  videos: { city: string | null } | null;
};

function intEnv(name: string, fallback: number) {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

async function usage(db: SupabaseClient, api: string, n = 0): Promise<number> {
  const { data, error } = await db.rpc('bump_api_usage', { p_api: api, p_n: n });
  if (error) throw error;
  return data as number;
}

const searchers: Searchers = {
  kakao: async (q, o) => (await searchKakaoPlaces(q, { categoryGroupCode: o.categoryGroupCode, size: 15 })).documents.map((d) => fromKakao(d)),
  google: async (q, o) => (await searchGooglePlaces(q, { near: o.near, radiusM: o.radiusM, pageSize: 10, fields: 'basic' })).map((p) => fromGoogle(p)),
};

/** 장소를 places 표에 넣거나(새 곳) 최신 정보로 고치고 id를 돌려줍니다. 영업시간·TourAPI 정보는 건드리지 않습니다. */
async function savePlace(db: SupabaseClient, place: Place, row: PlaceRow): Promise<{ id: string; hours_checked_at: string | null }> {
  const { data: existing, error } = await db
    .from('places')
    .select('id, hours_checked_at')
    .eq('provider', row.provider)
    .eq('provider_place_id', row.provider_place_id)
    .maybeSingle();
  if (error) throw error;
  if (existing) {
    const patch: Partial<PlaceRow> = { lat: row.lat, lng: row.lng, fetched_at: row.fetched_at, category: row.category };
    if (place.provider === 'kakao') Object.assign(patch, { name: row.name, address: row.address, phone: row.phone, url: row.url });
    const { error: upErr } = await db.from('places').update(patch).eq('id', existing.id);
    if (upErr) throw upErr;
    return existing;
  }
  const { data, error: insErr } = await db.from('places').insert(row).select('id, hours_checked_at').single();
  if (insErr) throw insErr;
  return data;
}

/** 구글로 찾은 국내 장소와 같은 곳이 이미 카카오 장소로 저장돼 있으면 그 id(같은 곳이 두 줄로 저장되지 않게) */
async function storedKakaoTwin(db: SupabaseClient, place: Place, names: Array<string | null | undefined>) {
  const { lat, lng } = place.location;
  const box = 0.003; // 약 300m
  const { data, error } = await db
    .from('places')
    .select('id, name, lat, lng, hours_checked_at')
    .eq('provider', 'kakao')
    .gte('lat', lat - box)
    .lte('lat', lat + box)
    .gte('lng', lng - box)
    .lte('lng', lng + box)
    .limit(50);
  if (error) throw error;
  const id = sameStoredPlace(place, names, data ?? []);
  return id ? (data ?? []).find((p) => p.id === id)! : null;
}

/** 국내 장소 하나에 TourAPI 영업시간 붙이기. 하루 한도를 넘으면 false */
async function checkHours(db: SupabaseClient, placeId: string, place: Pick<Place, 'name' | 'location' | 'category'>) {
  if ((await usage(db, 'tour_api_places')) >= TOUR_DAILY()) return { ran: false, found: false };
  await usage(db, 'tour_api_places', 1);
  const { hours, tour } = await lookupDomesticHours(place);
  const { data: cur } = await db.from('places').select('extra').eq('id', placeId).single();
  const extra = { ...((cur?.extra as Record<string, unknown>) ?? {}), tour: tour ?? null };
  const { error } = await db
    .from('places')
    .update({ opening_hours: hours, hours_checked_at: new Date().toISOString(), extra })
    .eq('id', placeId);
  if (error) throw error;
  return { ran: true, found: Boolean(hours) };
}

const asCategory = (c: string | null): PlaceCategory | null =>
  (PLACE_CATEGORIES as readonly string[]).includes(c ?? '') ? (c as PlaceCategory) : null;

/** 같은 도시·같은 이름으로 이미 결론 난 줄(연결 또는 못 찾음)이 있으면 그걸 씁니다. */
async function sibling(db: SupabaseClient, city: string, nameKo: string) {
  const { data, error } = await db
    .from('video_places')
    .select('place_id, match_status, match_provider, match_score, match_note, videos!inner(city)')
    .eq('videos.city', city)
    .eq('name_ko', nameKo)
    .in('match_status', ['matched', 'skipped', 'unmatched'])
    .order('match_status') // matched → skipped → unmatched 순
    .limit(1);
  if (error) throw error;
  return data?.[0] ?? null;
}

/**
 * 수집 도시 표에 없는 도시(즉석 검색 4.6c로 생긴 도시)의 범위. 국내는 카카오, 해외는 구글로 도시 이름을 한 번 찾아 그 실행 동안만 씀
 * (구글 약관상 좌표를 오래 두지 않으려고 DB에는 저장하지 않음). 못 찾으면 범위 검사 없이(지금까지와 같음)
 */
export async function resolveCityInfo(city: string, domestic: boolean, onGoogle: () => Promise<void>): Promise<CityInfo | undefined> {
  const known = cityInfo(city);
  if (known) return known;
  try {
    if (domestic) {
      const top = (await searchKakaoPlaces(city, { size: 1 })).documents[0];
      if (!top) return undefined;
      const p = fromKakao(top);
      return { city, isDomestic: true, nameEn: city, center: p.location, radiusKm: 25, country: 'KR', currency: 'KRW', timeZone: 'Asia/Seoul', addressToken: city };
    }
    await onGoogle();
    const top = (await searchGooglePlaces(city, { includedType: 'locality', pageSize: 1 }))[0];
    if (!top) return undefined;
    const p = fromGoogle(top);
    return { city, isDomestic: false, nameEn: city, center: p.location, radiusKm: 40, country: '', currency: '', timeZone: '' };
  } catch (e) {
    console.warn('[link] 도시 위치 찾기 실패', city, String(e));
    return undefined;
  }
}

/**
 * opts.videoIds: 이 영상들의 장소만(즉석 검색이 방금 읽은 영상을 일정 전에 바로 연결, 4.6c)
 * opts.budgetMs: 새 장소를 시작할 수 있는 시간(기본 200초) · opts.skipHours: 끝난 뒤 영업시간 채우기를 건너뜀
 */
export async function runLinkStep(opts: { first?: boolean; videoIds?: string[]; budgetMs?: number; skipHours?: boolean } = {}): Promise<LinkStepResult> {
  const result: LinkStepResult = { matched: 0, reused: 0, unmatched: 0, skipped: 0, errors: 0, hoursChecked: 0, hoursFound: 0, googleCalls: 0, kakaoCalls: 0, more: false };
  const kakaoOn = isKakaoLocalConfigured();
  const googleOn = isGooglePlacesConfigured();
  if (!kakaoOn && !googleOn) return { ...result, stopReason: 'KAKAO_REST_API_KEY·GOOGLE_MAPS_SERVER_KEY가 없어 건너뜀' };
  if (!serverEnv().supabaseSecretKey) return { ...result, stopReason: 'SUPABASE_SECRET_KEY가 없어 건너뜀' };

  const db = createAdminClient();
  const started = Date.now();
  if (opts.first) await db.rpc('expire_google_place_cache');

  type Status = 'matched' | 'unmatched' | 'skipped';
  const memo = new Map<string, { placeId: string | null; status: Status; provider: 'kakao' | 'google' | null; score: number | null; note: string | null }>();
  const count = (status: Status) => {
    if (status === 'matched') result.reused++;
    else if (status === 'skipped') result.skipped++;
    else result.unmatched++;
  };

  const budgetMs = opts.budgetMs ?? STEP_BUDGET_MS;
  // 수집 도시 22곳 + 즉석 검색으로 생긴 도시(active=false). 국내·해외는 표의 값으로
  const { data: cityRows } = await db.from('collect_cities').select('city, is_domestic');
  const isDomesticOf = new Map<string, boolean>([...CITIES.map((c) => [c.city, c.isDomestic] as const), ...(cityRows ?? []).map((c) => [c.city as string, c.is_domestic as boolean] as const)]);
  const infos = new Map<string, Promise<CityInfo | undefined>>();
  const infoOf = (city: string) => {
    if (!infos.has(city))
      infos.set(
        city,
        resolveCityInfo(city, isDomesticOf.get(city) ?? true, async () => {
          result.googleCalls++;
          await usage(db, 'google_text_search', 1);
        }),
      );
    return infos.get(city)!;
  };

  while (Date.now() - started < budgetMs) {
    const googleLeft = googleOn ? GOOGLE_DAILY() - (await usage(db, 'google_text_search')) : 0;
    const cities = [...isDomesticOf].filter(([, dom]) => (dom ? kakaoOn : googleLeft > 0)).map(([city]) => city);
    if (!cities.length) {
      result.stopReason = googleOn ? '오늘 구글 검색 한도 도달(국내는 키 없음)' : '해당 키 없음';
      break;
    }
    let q = db
      .from('video_places')
      .select('id, name_ko, name_local, category, match_attempts, videos!inner(city)')
      .eq('match_status', 'pending')
      .lt('match_attempts', MAX_ATTEMPTS)
      .in('videos.city', cities);
    if (opts.videoIds) q = q.in('video_id', opts.videoIds.length ? opts.videoIds : ['-']);
    const { data, error } = await q.order('id').limit(BATCH);
    if (error) throw error;
    const rows = (data ?? []) as unknown as Row[];
    if (!rows.length) {
      result.stopReason = googleOn && googleLeft <= 0 ? '국내 연결 끝, 해외는 오늘 구글 한도 도달' : '연결할 장소 없음';
      break;
    }

    for (const r of rows) {
      if (Date.now() - started >= budgetMs) break;
      const city = r.videos?.city ?? '';
      const domestic = isDomesticOf.get(city) ?? true;
      const info = await infoOf(city);
      if (!domestic && GOOGLE_DAILY() - (await usage(db, 'google_text_search')) <= 0) continue;
      const key = `${city}|${normalizeName(r.name_ko)}`;
      const now = new Date().toISOString();
      try {
        const prior = memo.get(key) ?? (await sibling(db, city, r.name_ko).then((s) =>
          s ? { placeId: s.place_id as string | null, status: s.match_status as Status, provider: s.match_provider as 'kakao' | 'google' | null, score: s.match_score as number | null, note: s.match_note as string | null } : null,
        ));
        if (prior) {
          await db
            .from('video_places')
            .update({
              place_id: prior.placeId,
              match_status: prior.status,
              match_provider: prior.provider,
              match_score: prior.score,
              match_note: prior.status === 'matched' ? '같은 이름 재사용' : prior.note,
              matched_at: prior.status === 'matched' ? now : null,
              match_tried_at: now,
              match_attempts: r.match_attempts + 1,
            })
            .eq('id', r.id);
          memo.set(key, prior);
          count(prior.status);
          continue;
        }

        const skip = async (note: string, provider: 'kakao' | 'google' | null) => {
          await db
            .from('video_places')
            .update({ match_status: 'skipped', match_provider: provider, match_score: null, match_note: note, match_tried_at: now, match_attempts: r.match_attempts + 1 })
            .eq('id', r.id);
          memo.set(key, { placeId: null, status: 'skipped', provider, score: null, note });
          result.skipped++;
        };

        // 일반 명칭("숙소", "브런치 카페")은 찾지 않음. 검색하면 아무 가게에나 붙음
        const prepared = prepareInput({ nameKo: r.name_ko, nameLocal: r.name_local, category: asCategory(r.category) }, info);
        if ('skip' in prepared) {
          await skip(prepared.skip, null);
          continue;
        }
        const input = prepared.input;
        let found: FindResult;
        if (domestic) {
          found = await findDomesticPlace(input, info, searchers);
          result.kakaoCalls += found.calls;
          await usage(db, 'kakao_local', found.calls);
        } else {
          found = await findOverseasPlace(input, info, searchers);
          result.googleCalls += found.calls;
          await usage(db, 'google_text_search', found.calls);
        }
        let provider: 'kakao' | 'google' = domestic ? 'kakao' : 'google';
        // 국내인데 카카오가 못 찾으면 구글로 한 번 더(하루 구글 한도 안에서)
        if (domestic && !found.ok && googleOn && GOOGLE_DAILY() - (await usage(db, 'google_text_search')) > 0) {
          const g = await findDomesticByGoogle(input, info, searchers);
          result.googleCalls += g.calls;
          await usage(db, 'google_text_search', g.calls);
          if (g.ok) {
            found = g;
            provider = 'google';
          } else {
            found = { ...found, reason: `${found.reason} · ${g.reason}`, elsewhere: found.elsewhere ?? g.elsewhere };
          }
        }
        // 이 도시에선 못 찾고 다른 지역에 같은 이름이 있으면(출발 공항·경유역 등) 이 도시 장소가 아니므로 제외
        if (!found.ok && found.elsewhere) {
          await skip(`다른 지역 장소(${found.elsewhere})`, provider);
          continue;
        }

        if (!found.ok) {
          const note = `${found.reason}${found.bestName ? ` (가장 비슷: ${found.bestName}, ${found.bestScore})` : ''}`;
          await db
            .from('video_places')
            .update({ match_status: 'unmatched', match_provider: provider, match_score: found.bestScore, match_note: note, match_tried_at: now, match_attempts: r.match_attempts + 1 })
            .eq('id', r.id);
          memo.set(key, { placeId: null, status: 'unmatched', provider, score: found.bestScore, note });
          result.unmatched++;
          continue;
        }

        const place = { ...found.place, city, isDomestic: domestic };
        // 구글로 찾은 국내 장소가 이미 카카오 장소로 있으면 그쪽에 연결(같은 곳 두 줄 방지, 카카오 쪽엔 영업시간도 붙음)
        const twin = domestic && provider === 'google' ? await storedKakaoTwin(db, place, [r.name_ko, r.name_local]) : null;
        if (twin) provider = 'kakao';
        const saved = twin
          ? { id: twin.id as string, hours_checked_at: twin.hours_checked_at as string | null }
          : await savePlace(db, place, toPlaceRow(place, provider === 'kakao' ? {} : { ownName: { name: r.name_ko, nameLocal: r.name_local } }));
        await db
          .from('video_places')
          .update({ place_id: saved.id, match_status: 'matched', match_provider: provider, match_score: found.score, match_note: null, matched_at: now, match_tried_at: now, match_attempts: r.match_attempts + 1 })
          .eq('id', r.id);
        memo.set(key, { placeId: saved.id, status: 'matched', provider, score: found.score, note: null });
        result.matched++;

        if (provider === 'kakao' && isTourApiConfigured() && !saved.hours_checked_at) {
          try {
            const h = await checkHours(db, saved.id, place);
            if (h.ran) result.hoursChecked++;
            if (h.found) result.hoursFound++;
          } catch (e) {
            console.warn('[link] TourAPI 실패', r.name_ko, String(e));
          }
        }
      } catch (e) {
        result.errors++;
        const attempts = r.match_attempts + 1;
        const note = `오류: ${String(e instanceof Error ? e.message : e).slice(0, 300)}`;
        await db
          .from('video_places')
          .update({ match_attempts: attempts, match_note: note, match_tried_at: now, ...(attempts >= MAX_ATTEMPTS ? { match_status: 'unmatched' } : {}) })
          .eq('id', r.id);
        // 한도 초과·키 오류면 이번 단계는 그만
        if (/ 429| 401| 403/.test(note)) {
          result.stopReason = note;
          return result;
        }
      }
    }
  }

  // 연결은 끝났고 시간이 남으면: 영업시간을 아직 안 봤거나 30일 지난 국내 장소 채우기(키가 나중에 생긴 경우 포함)
  if (!opts.skipHours && !result.stopReason?.startsWith('오류') && isTourApiConfigured() && Date.now() - started < budgetMs) {
    const stale = new Date(Date.now() - HOURS_REFRESH_DAYS * 86_400_000).toISOString();
    const { data: todo } = await db
      .from('places')
      .select('id, name, lat, lng, category')
      .eq('provider', 'kakao')
      .or(`hours_checked_at.is.null,hours_checked_at.lt.${stale}`)
      .limit(100);
    for (const p of todo ?? []) {
      if (Date.now() - started >= budgetMs) break;
      try {
        const h = await checkHours(db, p.id, { name: p.name, location: { lat: p.lat, lng: p.lng }, category: asCategory(p.category) ?? '기타' });
        if (!h.ran) break;
        result.hoursChecked++;
        if (h.found) result.hoursFound++;
      } catch (e) {
        console.warn('[link] TourAPI 실패', p.name, String(e));
        break;
      }
    }
  }

  result.more = !result.stopReason;
  return result;
}

/** 연결 현황(디스코드 요약용) */
export async function linkSummary() {
  const db = createAdminClient();
  const count = async (status: string) => {
    const { count, error } = await db.from('video_places').select('id', { count: 'exact', head: true }).eq('match_status', status);
    if (error) throw error;
    return count ?? 0;
  };
  const [matched, unmatched, skipped, pending] = await Promise.all([count('matched'), count('unmatched'), count('skipped'), count('pending')]);
  const [checked, withHours] = await Promise.all([
    db.from('places').select('id', { count: 'exact', head: true }).eq('provider', 'kakao').not('hours_checked_at', 'is', null),
    db.from('places').select('id', { count: 'exact', head: true }).eq('provider', 'kakao').not('opening_hours', 'is', null),
  ]);
  return { matched, unmatched, skipped, pending, hoursChecked: checked.count ?? 0, hoursFound: withHours.count ?? 0 };
}
