import 'server-only';
import { isSupabaseConfigured, serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { cityInfo, type CityInfo } from '@/lib/places/cities';
import { fromPlaceRow, type PlaceRow } from '@/lib/places/db';
import { distanceM } from '@/lib/places/geo';
import { fromGoogle, GoogleSearchBudget, isGooglePlacesConfigured, isRegionPlace, searchGooglePlaces } from '@/lib/places/google';
import { fromKakao, isKakaoLocalConfigured, searchKakaoPlaces } from '@/lib/places/kakao';
import { pickBest } from '@/lib/places/match';
import type { LatLng, Place } from '@/lib/places/types';
import type { TripConditions } from './conditions';
import { mergeCandidates, oneBranchPerChain, placeAreaCenters, sameName, SKIP_CATEGORIES, videoNotes, YOUTUBE_VIDEOS_MAX, type PlanAnchor, type PlanCandidate, type RawCandidate, type TripAnchors } from './plan';
import { gatewayOf } from './skeleton';
import { intercityEstimate } from '@/lib/places/intercity';
import type { TripSkeleton } from './skeleton';

/**
 * 일정 생성에 쓸 장소 후보 모으기 (WBS 3.4). 여기서 모은 곳만 일정에 들어갑니다.
 *
 * 1. 유튜브 DB: 그 도시 영상 속 장소 중 카카오·구글 장소와 연결된 곳(숨김 제외). 여러 영상에 나온 곳이 먼저.
 * 2. 검색
 *    - 국내(카카오): 뼈대 지역마다 위치를 찾고(1회) 그 근처 맛집·카페·가볼 곳(3회). 카카오 장소 검색은 한도가 넉넉함
 *    - 해외(구글, 품질 결정 2026-12-06의 7회 규칙): 도시 전체 3회 + 날짜별 첫 지역 식당 4회
 * 3. 꼭 갈 곳: 이름마다 1회 검색해 도시 안에서 이름이 맞는 곳(7회와 별도)
 * 영업시간이 이미 있는 곳(DB에 확인해 둔 국내 장소, 구글 full 검색)은 그대로 씁니다.
 */

export type CandidatePool = {
  candidates: PlanCandidate[];
  /** 지역 이름 → 중심 좌표(찾은 것만) */
  areaCenters: Array<{ area: string; center: LatLng }>;
  calls: { kakao: number; google: number };
};

/** 유튜브 후보 최대 수(프롬프트 길이) */
const YOUTUBE_MAX = 70;
/** 지역마다 분류별 검색 결과에서 쓰는 수 */
const PER_SEARCH = 6;
/** 해외 지역 중심을 정할 때 식당 검색 결과 중 이 반경 안만 평균 */
const AREA_SPREAD_M = 3000;

type Ctx = { city: CityInfo | undefined; cityName: string; domestic: boolean; calls: { kakao: number; google: number } };

async function limited<T>(tasks: Array<() => Promise<T>>, size = 6): Promise<T[]> {
  const out: T[] = new Array(tasks.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, tasks.length) }, async () => {
      while (next < tasks.length) {
        const i = next++;
        out[i] = await tasks[i]();
      }
    }),
  );
  return out;
}

const inCity = (ctx: Ctx, p: Place) =>
  ctx.domestic
    ? !ctx.city?.addressToken || (p.address ?? '').includes(ctx.city.addressToken)
    : !ctx.city || distanceM(p.location, ctx.city.center) <= ctx.city.radiusKm * 1000;

// ── 유튜브 DB ─────────────────────────────────────────────

type VideoPlaceRow = {
  video_id: string;
  timestamp_seconds: number | null;
  note: string | null;
  tip: string | null;
  place_id: string;
  places: (PlaceRow & { id: string }) | null;
};

/** 그 도시 영상 속 장소(연결된 것만)를 장소별로 모읍니다. DB가 없으면 [] */
export async function youtubeCandidates(cityName: string, domestic: boolean): Promise<RawCandidate[]> {
  if (!isSupabaseConfigured() || !serverEnv().supabaseSecretKey) return [];
  const db = createAdminClient();
  const { data, error } = await db
    .from('video_places')
    .select('video_id, timestamp_seconds, note, tip, place_id, places!inner(id, provider, provider_place_id, name, name_local, category, address, city, lat, lng, phone, url, opening_hours, extra, hidden, hours_checked_at)')
    .eq('match_status', 'matched')
    .eq('places.city', cityName)
    .eq('places.hidden', false)
    .not('places.lat', 'is', null)
    .range(0, 2999);
  if (error) {
    console.warn('[candidates] 유튜브 장소 읽기 실패', error.message);
    return [];
  }
  const byPlace = new Map<string, { row: PlaceRow & { id: string }; videos: Set<string>; scenes: Array<{ videoId: string; timestampSeconds: number | null }>; first: VideoPlaceRow; notes: string[]; tips: string[] }>();
  for (const r of (data ?? []) as unknown as VideoPlaceRow[]) {
    if (!r.places) continue;
    const e = byPlace.get(r.place_id) ?? { row: r.places, videos: new Set<string>(), scenes: [], first: r, notes: [], tips: [] };
    // 영상마다 처음 나온 장면 하나(장소 상세에 영상별 링크)
    if (!e.videos.has(r.video_id) && e.scenes.length < YOUTUBE_VIDEOS_MAX) e.scenes.push({ videoId: r.video_id, timestampSeconds: r.timestamp_seconds });
    e.videos.add(r.video_id);
    if (r.note?.trim()) e.notes.push(r.note.trim());
    if (r.tip?.trim()) e.tips.push(r.tip.trim());
    byPlace.set(r.place_id, e);
  }
  const out: RawCandidate[] = [];
  for (const e of [...byPlace.values()].sort((a, b) => b.videos.size - a.videos.size)) {
    const place = fromPlaceRow(e.row, domestic);
    if (!place || SKIP_CATEGORIES.includes(place.category) || place.category === '기타') continue;
    out.push({
      place,
      source: 'youtube',
      mustVisit: null,
      youtube: { mentions: e.videos.size, videoId: e.first.video_id, timestampSeconds: e.first.timestamp_seconds, ...videoNotes(e.notes, e.tips), videos: e.scenes },
      // 국내 장소는 영업시간 확인 작업(2.4)이 hours_checked_at을 남김
      hoursChecked: Boolean(e.row.hours_checked_at) || Boolean(e.row.opening_hours),
    });
    if (out.length >= YOUTUBE_MAX) break;
  }
  return out;
}

// ── 국내 검색(카카오) ─────────────────────────────────────

async function kakao(ctx: Ctx, query: string, opts: { near?: LatLng; radiusM?: number; group?: string; size?: number } = {}) {
  ctx.calls.kakao++;
  try {
    const r = await searchKakaoPlaces(query, { near: opts.near, radiusM: opts.radiusM, categoryGroupCode: opts.group, size: opts.size ?? 15 });
    return r.documents.map((d) => fromKakao(d, ctx.cityName)).filter((p) => inCity(ctx, p));
  } catch (e) {
    console.warn('[candidates] 카카오 검색 실패', query, String(e));
    return [];
  }
}

async function domesticSearch(ctx: Ctx, areas: string[]) {
  const centers: Array<{ area: string; center: LatLng }> = [];
  const found: RawCandidate[] = [];
  await limited(
    areas.map((area) => async () => {
      // "대릉원 일대"처럼 꼬리말이 붙으면 카카오가 못 찾음 → 떼고, 그래도 없으면 지역 이름만으로
      const name = area.replace(/\s*(일대|주변|근처|일원|쪽|부근|지구|거리)$/, '').trim() || area;
      let hit = (await kakao(ctx, `${ctx.cityName} ${name}`, { size: 1 }))[0];
      if (!hit && name !== area) hit = (await kakao(ctx, `${ctx.cityName} ${area}`, { size: 1 }))[0];
      const center = hit?.location ?? null;
      if (center) centers.push({ area, center });
      // 위치를 못 찾아도 도시 안에서 지역 이름으로 검색(주소로 도시 안만 남김)
      const near = center ? { near: center, radiusM: 2500 } : {};
      const [food, cafe, sights] = await Promise.all([
        kakao(ctx, `${name} 맛집`, { ...near, group: 'FD6' }),
        kakao(ctx, `${name} 카페`, { ...near, group: 'CE7' }),
        kakao(ctx, `${name} 가볼만한곳`, near),
      ]);
      for (const p of [...food.slice(0, PER_SEARCH), ...cafe.slice(0, 4), ...sights.slice(0, PER_SEARCH)]) {
        found.push({ place: p, source: 'search', mustVisit: null, youtube: null, hoursChecked: false, area });
      }
    }),
  );
  return { centers, found };
}

// ── 해외 검색(구글) ───────────────────────────────────────

async function google(ctx: Ctx, query: string, opts: { near?: LatLng; radiusM?: number; type?: string; bias?: boolean } = {}) {
  ctx.calls.google++;
  try {
    const r = await searchGooglePlaces(query, { near: opts.bias === false ? undefined : (opts.near ?? ctx.city?.center), radiusM: opts.radiusM ?? (ctx.city ? ctx.city.radiusKm * 1000 : 30_000), includedType: opts.type, pageSize: 20, fields: 'full' });
    return r.map((p) => fromGoogle(p, ctx.cityName)).filter((p) => inCity(ctx, p));
  } catch (e) {
    console.warn('[candidates] 구글 검색 실패', query, String(e));
    return [];
  }
}

/** 평점이 너무 낮거나 리뷰가 거의 없는 곳, 장소가 아닌 지역(예: "교토시")은 뺌(구글만) */
const decent = (p: Place) => !isRegionPlace(p) && (p.rating == null || (p.rating >= 3.8 && (p.ratingCount ?? 0) >= 30));

async function overseasSearch(ctx: Ctx, c: TripConditions, skeleton: TripSkeleton) {
  const budget = new GoogleSearchBudget();
  const interest = c.interests.find((x) => x !== '맛집') ?? '명소';
  const cityQueries = [`${ctx.cityName} 가볼만한 곳`, `${ctx.cityName} ${interest}`, `${ctx.cityName} 카페 디저트`];
  // 날마다 첫 지역의 식당(4회). 같은 지역은 한 번만
  const dayAreas = [...new Set(skeleton.days.filter((d) => d.kind !== 'travel').map((d) => d.areas[0]).filter(Boolean))];
  const tasks: Array<() => Promise<{ area: string | null; places: Place[] }>> = [];
  for (const q of cityQueries) if (budget.take('city')) tasks.push(async () => ({ area: null, places: await google(ctx, q) }));
  for (const area of dayAreas) {
    if (!budget.take('restaurant')) break;
    tasks.push(async () => ({ area, places: await google(ctx, `${area} 맛집`, { type: 'restaurant' }) }));
  }
  const results = await limited(tasks, 7);
  const centers: Array<{ area: string; center: LatLng }> = [];
  const found: RawCandidate[] = [];
  for (const r of results) {
    const places = r.places.filter(decent);
    if (r.area && places.length) {
      // 지역 식당 결과의 가운데를 그 지역 중심으로(첫 결과 근처만)
      const near = places.filter((p) => distanceM(p.location, places[0].location) <= AREA_SPREAD_M);
      centers.push({
        area: r.area,
        center: { lat: near.reduce((s, p) => s + p.location.lat, 0) / near.length, lng: near.reduce((s, p) => s + p.location.lng, 0) / near.length },
      });
    }
    for (const p of places.slice(0, r.area ? 8 : 12)) found.push({ place: p, source: 'search', mustVisit: null, youtube: null, hoursChecked: Boolean(p.openingHours), area: r.area });
  }
  return { centers, found };
}

// ── 꼭 갈 곳 ──────────────────────────────────────────────

/** 지역으로 본 꼭 갈 곳 주변 명소를 찾는 반경 */
const REGION_SIGHTS_M = 5_000;
/** 이보다 여행 도시 중심에 가까운 지역 결과는 그 도시 자체로 봄 */
const REGION_NOT_CITY_M = 5_000;
/** 이름에 꼭 갈 곳이 붙은 가게가 이만큼이면 지역으로 봄 */
const REGION_NAMED_MIN = 3;
const compact = (s: string) => s.replace(/\s+/g, '').toLowerCase();
/** 지역 꼭 갈 곳에서 후보로 넣는 명소 수(맨 앞 1곳이 꼭 갈 곳) */
const REGION_SIGHTS = 8;

async function mustVisitSearch(ctx: Ctx, names: string[]): Promise<RawCandidate[]> {
  const out = await limited(
    names.map((m) => async (): Promise<RawCandidate[]> => {
      const places = ctx.domestic
        ? await kakao(ctx, `${ctx.cityName} ${m}`)
        : // 위치를 잡으면 구글이 지역 결과(교토시·Hoi An)를 빼고 줘서 위치 없이(검색어에 도시 이름, 결과는 도시 반경 안만)
          await google(ctx, ctx.city ? `${m} ${ctx.city.nameEn}` : m, { bias: false });
      // 위쪽에 지역(예: 오사카의 "교토" → 교토시, "지우펀", "호이안")이면 이름이 비슷한 가게를 고르지 않고
      // 그 지역 명소를 한 번 더 찾아 가장 알려진 곳을 꼭 갈 곳으로, 나머지는 그 지역 후보로 넣음(3.7 검수 2번)
      // 지역이 교토 역 같은 결과 뒤에 올 때도 있어 위 3개를 봄. 여행 도시 자체(예: 파리)는 제외
      const region = places.slice(0, 3).find((p) => isRegionPlace(p) && (!ctx.city || distanceM(p.location, ctx.city.center) > REGION_NOT_CITY_M));
      if (region) return regionSights(ctx, m, region.location);
      // 구글이 지역 결과를 안 줄 때도 있음(같은 검색 3번 중 1번 "호이안"에 Hoi An이 없음). 그 이름이 붙은 서로 다른 가게가
      // 위 5곳 중 3곳 이상이면 지역으로 봄(루브르·바나힐 같은 장소는 결과가 1곳). 가운데는 그 가게들의 평균 좌표
      const named = ctx.domestic ? [] : places.slice(0, 5).filter((p) => compact(p.name).includes(compact(m)));
      if (named.length >= REGION_NAMED_MIN) {
        return regionSights(ctx, m, { lat: named.reduce((a, p) => a + p.location.lat, 0) / named.length, lng: named.reduce((a, p) => a + p.location.lng, 0) / named.length });
      }
      const usable = places.filter((p) => !SKIP_CATEGORIES.includes(p.category) && !isRegionPlace(p));
      const pick = pickBest([m], null, usable.map((p, rank) => ({ item: p, name: p.name, category: p.category, rank })));
      // 이름이 어느 정도 맞아야 함(엉뚱한 가게를 꼭 갈 곳으로 넣지 않음). 맨 위 결과는 조금 봐줌
      const place = pick.ok ? pick.item : null;
      if (!place) return [];
      return [{ place, source: 'search', mustVisit: m, youtube: null, hoursChecked: Boolean(place.openingHours) }];
    }),
    4,
  );
  return out.flat();
}

/** 지역 꼭 갈 곳: 그 지역 중심 5km 안 관광지. 리뷰가 가장 많은 곳을 꼭 갈 곳으로(구글 1회 더) */
async function regionSights(ctx: Ctx, m: string, center: LatLng): Promise<RawCandidate[]> {
  const sights = (await google(ctx, `${m} 명소`, { near: center, radiusM: REGION_SIGHTS_M, type: 'tourist_attraction' }))
    .filter((p) => decent(p) && !SKIP_CATEGORIES.includes(p.category) && distanceM(p.location, center) <= REGION_SIGHTS_M * 2)
    .slice(0, REGION_SIGHTS);
  const top = sights.reduce<Place | null>((a, p) => (!a || (p.ratingCount ?? 0) > (a.ratingCount ?? 0) ? p : a), null);
  return sights.map((p) => ({ place: p, source: 'search', mustVisit: p === top ? m : null, youtube: null, hoursChecked: Boolean(p.openingHours), area: m }));
}

/**
 * 후보 모으기. 키가 없는 공급자는 건너뜁니다(유튜브 DB만으로도 동작).
 * 유튜브·검색·꼭 갈 곳을 동시에 부르고 mergeCandidates로 합칩니다.
 */
export async function collectCandidates(c: TripConditions, skeleton: TripSkeleton, extra: RawCandidate[] = []): Promise<CandidatePool> {
  const cityName = c.destination!.city;
  const domestic = c.destination!.isDomestic;
  const ctx: Ctx = { city: cityInfo(cityName), cityName, domestic, calls: { kakao: 0, google: 0 } };
  const areas = [...new Set(skeleton.days.flatMap((d) => d.areas))];
  const canSearch = domestic ? isKakaoLocalConfigured() : isGooglePlacesConfigured();

  const [youtube, search, must] = await Promise.all([
    youtubeCandidates(cityName, domestic),
    canSearch ? (domestic ? domesticSearch(ctx, areas) : overseasSearch(ctx, c, skeleton)) : Promise.resolve({ centers: [], found: [] }),
    canSearch && c.mustVisit.length ? mustVisitSearch(ctx, c.mustVisit) : Promise.resolve([]),
  ]);
  const centers = placeAreaCenters(search.centers, [...must, ...extra]);
  const candidates = oneBranchPerChain(mergeCandidates([...must, ...extra, ...youtube, ...search.found], centers));
  return { candidates, areaCenters: centers, calls: ctx.calls };
}

/**
 * 수정용 후보(부분만 다시 짤 때). 처음보다 훨씬 적게 부릅니다.
 * - 지금 일정의 장소(keep: 그대로 둘 곳도 번호로 고를 수 있게) + 유튜브 DB(DB라 비용 없음)
 * - 국내(카카오, 무료): 고칠 날의 지역마다 4회 + AI가 수정 요청에서 뽑은 검색어(예: "광안리 횟집") 최대 2개
 * - 해외(구글, 1회 약 46원이 수정 게이지에서 빠짐): 수정 1번에 구글 검색 최대 1회.
 *   검색어가 있으면 그것, 없으면 일정에 없던 새 지역의 식당. 지금 일정에 있던 지역은 다시 찾지 않음
 * - 새로 생긴 꼭 갈 곳(지금 일정에 없는 것)만 1회씩
 */
export const GOOGLE_EDIT_SEARCHES = 1;
/**
 * 수정 검색어로 찾은 곳이 지금 일정의 모든 장소에서 이만큼 넘게 떨어졌으면(근교 당일치기) 그 근처 식당을 구글로 1회 더 찾음.
 * 3.7 검수 10번: "하루는 베르사유"에 베르사유 식당 후보가 없어 파리 식당을 그대로 두고 "이동 시간은 따로 확인해 주세요"라고 답함
 */
export const DAY_TRIP_M = 8000;
/** 근교 식당으로 보는 거리 */
const DAY_TRIP_FOOD_M = 3000;

export async function collectRevisionCandidates(
  c: TripConditions,
  opts: { areas: string[]; queries: string[]; keep: RawCandidate[]; knownAreas?: string[]; placedMustVisit?: string[]; /** 지금 일정 모든 장소 위치(근교 당일치기 판단) */ planPoints?: LatLng[] },
): Promise<CandidatePool> {
  const cityName = c.destination!.city;
  const domestic = c.destination!.isDomestic;
  const ctx: Ctx = { city: cityInfo(cityName), cityName, domestic, calls: { kakao: 0, google: 0 } };
  const canSearch = domestic ? isKakaoLocalConfigured() : isGooglePlacesConfigured();
  const known = new Set(opts.knownAreas ?? []);
  const allQueries = opts.queries.map((q) => q.trim()).filter(Boolean).slice(0, 2);
  const queries = domestic ? allQueries : allQueries.slice(0, GOOGLE_EDIT_SEARCHES);
  const searchAreas = domestic ? opts.areas : opts.areas.filter((a) => !known.has(a)).slice(0, Math.max(0, GOOGLE_EDIT_SEARCHES - queries.length));
  // 이미 일정(고정된 날 포함)에 들어 있는 꼭 갈 곳은 다시 찾지 않음
  const kept = new Set([...opts.keep.map((k) => k.mustVisit), ...(opts.placedMustVisit ?? [])].filter(Boolean));
  const newMust = c.mustVisit.filter((m) => !kept.has(m));

  const areaSearch = async () => {
    if (!canSearch) return { centers: [] as Array<{ area: string; center: LatLng }>, found: [] as RawCandidate[] };
    if (domestic) return domesticSearch(ctx, opts.areas);
    const found: RawCandidate[] = [];
    const centers: Array<{ area: string; center: LatLng }> = [];
    await limited(
      searchAreas.map((area) => async () => {
        const places = (await google(ctx, `${area} 맛집`, { type: 'restaurant' })).filter(decent);
        if (places.length) centers.push({ area, center: places[0].location });
        for (const p of places.slice(0, 8)) found.push({ place: p, source: 'search', mustVisit: null, youtube: null, hoursChecked: Boolean(p.openingHours), area });
      }),
    );
    return { centers, found };
  };
  const querySearch = async () => {
    if (!canSearch) return [];
    const lists = await Promise.all(queries.map((q) => (domestic ? kakao(ctx, `${cityName} ${q}`) : google(ctx, `${q} ${ctx.city?.nameEn ?? ''}`.trim()))));
    return lists.flatMap((l) => l.filter(decent).slice(0, 8)).map((p): RawCandidate => ({ place: p, source: 'search', mustVisit: null, youtube: null, hoursChecked: Boolean(p.openingHours) }));
  };

  // 해외 근교 당일치기: 검색어로 찾은 명소가 지금 일정에서 멀면 그 근처 식당(구글 1회 더). 지역 이름은 일정에 없던 새 지역
  const dayTripSearch = async (hits: RawCandidate[]): Promise<{ centers: Array<{ area: string; center: LatLng }>; found: RawCandidate[] }> => {
    const none = { centers: [], found: [] };
    if (domestic || !canSearch || !opts.planPoints?.length) return none;
    const sight = hits.find((h) => h.place.category !== '식당' && h.place.category !== '카페');
    if (!sight || !opts.planPoints.every((p) => distanceM(p, sight.place.location) > DAY_TRIP_M)) return none;
    const area = opts.areas.find((a) => !known.has(a)) ?? null;
    const places = (await google(ctx, `${area ?? sight.place.name} restaurant`, { near: sight.place.location, radiusM: DAY_TRIP_FOOD_M, type: 'restaurant' }))
      .filter((p) => decent(p) && distanceM(p.location, sight.place.location) <= DAY_TRIP_FOOD_M)
      .slice(0, 8);
    return {
      centers: area ? [{ area, center: sight.place.location }] : [],
      found: places.map((p) => ({ place: p, source: 'search', mustVisit: null, youtube: null, hoursChecked: Boolean(p.openingHours), area })),
    };
  };
  const queryP = querySearch();
  const [youtube, area, found, must, trip] = await Promise.all([
    youtubeCandidates(cityName, domestic),
    areaSearch(),
    queryP,
    canSearch && newMust.length ? mustVisitSearch(ctx, newMust) : Promise.resolve([]),
    queryP.then(dayTripSearch),
  ]);
  // 검색어 결과를 앞에 둬서 AI가 요청에 맞는 곳을 먼저 보게
  const centers = placeAreaCenters([...area.centers, ...trip.centers], [...must, ...opts.keep]);
  const candidates = oneBranchPerChain(mergeCandidates([...must, ...opts.keep, ...found, ...trip.found, ...youtube, ...area.found], centers));
  return { candidates, areaCenters: centers, calls: ctx.calls };
}

// ── 다른 곳으로 바꾸기 (WBS 4.8) ─────────────────────────────

/** 바꿀 곳 종류. 식당은 식당끼리, 카페는 카페끼리, 나머지(관광지·쇼핑)는 서로 */
export type SwapKind = 'food' | 'cafe' | 'sight';

/** 바꿀 곳을 찾는 반경(m). 지금 자리에서 걸어서·잠깐 타고 갈 만한 거리 */
export const SWAP_RADIUS_M = 3000;

/**
 * 일정의 한 곳을 바꿀 후보(4.8 "다른 곳으로 바꾸기"). AI 없이, 그 자리 근처에서:
 * 유튜브 DB(그 도시, 반경 안) + 국내는 카카오 1회(분류 그룹), 해외는 구글 1회(반경 안, 평점 거름).
 * 같은 곳 합치기·체인 한 지점은 mergeCandidates·oneBranchPerChain. 번호는 부르는 쪽이 다시 붙임.
 */
export async function collectSwapCandidates(c: TripConditions, near: LatLng, kind: SwapKind): Promise<CandidatePool> {
  const cityName = c.destination!.city;
  const domestic = c.destination!.isDomestic;
  const ctx: Ctx = { city: cityInfo(cityName), cityName, domestic, calls: { kakao: 0, google: 0 } };
  const canSearch = domestic ? isKakaoLocalConfigured() : isGooglePlacesConfigured();
  const within = (p: Place) => distanceM(p.location, near) <= SWAP_RADIUS_M;
  const search = async (): Promise<Place[]> => {
    if (!canSearch) return [];
    if (domestic) {
      const [query, group] = kind === 'food' ? ['맛집', 'FD6'] : kind === 'cafe' ? ['카페', 'CE7'] : ['가볼만한곳', undefined];
      return kakao(ctx, `${cityName} ${query}`, { near, radiusM: SWAP_RADIUS_M, group });
    }
    const [query, type] = kind === 'food' ? ['restaurant', 'restaurant'] : kind === 'cafe' ? ['cafe', 'cafe'] : ['tourist attraction', undefined];
    return (await google(ctx, query, { near, radiusM: SWAP_RADIUS_M, type })).filter(decent);
  };
  const [youtube, found] = await Promise.all([youtubeCandidates(cityName, domestic), search()]);
  const raws: RawCandidate[] = [
    ...youtube.filter((y) => within(y.place)),
    ...found.filter(within).map((p): RawCandidate => ({ place: p, source: 'search', mustVisit: null, youtube: null, hoursChecked: Boolean(p.openingHours) })),
  ];
  return { candidates: oneBranchPerChain(mergeCandidates(raws)), areaCenters: [], calls: ctx.calls };
}

// ── 공항·역·숙소 위치 (3.7 검수 5번) ─────────────────────────

/** 공항은 도시에서 이만큼 떨어져 있어도 씀(간사이·나리타는 도시 반경 밖) */
const AIRPORT_MAX_M = 100_000;

/**
 * 날마다 일정이 시작·끝나는 곳의 좌표. 도착·출발 공항·역은 조건의 이름(없으면 그 도시 공항, 국내 기차·버스는 표의 도착역)으로,
 * 숙소는 숙소 지역(뼈대 지역 가운데 같은 이름이 있으면 그 좌표, 없으면 검색 1회)으로 찾습니다.
 * 국내는 카카오(무료), 해외는 구글 1~3회(공항 1~2·숙소 0~1). 못 찾으면 그 기준점은 null(구간 없이 그대로).
 */
export async function findAnchors(
  c: TripConditions,
  skeleton: Pick<TripSkeleton, 'lodging'>,
  areaCenters: Array<{ area: string; center: LatLng }>,
): Promise<{ anchors: TripAnchors; calls: { kakao: number; google: number } }> {
  const cityName = c.destination!.city;
  const domestic = c.destination!.isDomestic;
  const ctx: Ctx = { city: cityInfo(cityName), cityName, domestic, calls: { kakao: 0, google: 0 } };
  const canSearch = domestic ? isKakaoLocalConfigured() : isGooglePlacesConfigured();
  const gw = gatewayOf(c);

  const gatewayName = (name: string | null | undefined): string | null => {
    if (!gw.kind) return null;
    if (gw.kind === 'station') {
      if (name?.trim() && name.trim() !== '서울역') return name.trim();
      const est = intercityEstimate('서울', cityName);
      return (c.intercityMode === 'express_bus' ? est.bus ?? est.ktx : est.ktx ?? est.bus)?.to ?? null;
    }
    const base = name?.trim().replace(/\s*(국제)?공항$/, '') || (domestic ? cityName : ctx.city?.nameEn ?? cityName);
    return domestic ? `${base} 공항` : `${base} airport`;
  };
  const findGateway = async (query: string | null, kind: 'arrive' | 'depart'): Promise<PlanAnchor | null> => {
    if (!query || !canSearch) return null;
    if (domestic) {
      const hit = (await kakao(ctx, query, { size: 5 })).find((p) => p.category === '교통');
      return hit ? { kind, name: hit.name, location: hit.location } : null;
    }
    ctx.calls.google++;
    try {
      const r = await searchGooglePlaces(query, { near: ctx.city?.center, radiusM: 50_000, includedType: 'airport', pageSize: 3 });
      const hit = r.map((p) => fromGoogle(p, cityName)).find((p) => !ctx.city || distanceM(p.location, ctx.city.center) <= AIRPORT_MAX_M);
      return hit ? { kind, name: hit.name, location: hit.location } : null;
    } catch (e) {
      console.warn('[candidates] 공항 검색 실패', query, String(e));
      return null;
    }
  };
  const findLodging = async (): Promise<PlanAnchor | null> => {
    const area = skeleton.lodging?.area?.trim();
    if (!area) return null;
    const name = `숙소(${area})`;
    const known = areaCenters.find((x) => sameName(x.area, area));
    if (known) return { kind: 'lodging', name, location: known.center };
    if (!canSearch) return null;
    const places = domestic ? await kakao(ctx, `${cityName} ${area}`, { size: 5 }) : await google(ctx, `${area} ${ctx.city?.nameEn ?? cityName}`);
    const hit = places.find((p) => p.category !== '교통') ?? places[0];
    return hit ? { kind: 'lodging', name, location: hit.location } : null;
  };

  const arriveQ = gatewayName(c.outbound?.to);
  const departQ = gatewayName(c.inbound?.from);
  const [arrive, departOwn, lodging] = await Promise.all([
    findGateway(arriveQ, 'arrive'),
    departQ && departQ !== arriveQ ? findGateway(departQ, 'depart') : Promise.resolve(null),
    findLodging(),
  ]);
  const depart = departOwn ?? (arrive && departQ === arriveQ ? { ...arrive, kind: 'depart' as const } : null);
  return { anchors: { arrive, depart, lodging }, calls: ctx.calls };
}
