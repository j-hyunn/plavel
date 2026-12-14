import 'server-only';
import { kakaoEnv } from '@/lib/kakao';
import { kakaoCategory } from './category';
import { NoRouteError } from './geo';
import type { LatLng, Place, RouteLeg, RouteStep } from './types';

/**
 * 카카오 로컬(장소 검색)과 카카오맵 경로(대중교통·도보) (WBS 2.2)
 * 문서: https://developers.kakao.com/docs/ko/kakaomap/rest-api
 * 키: 로그인과 같은 REST API 키(KAKAO_REST_API_KEY). 쿼터: 장소 검색 넉넉함, 대중교통·도보 경로 각 하루 1,000건 무료.
 * 카카오 운영정책상 응답은 화면 편의를 위해서만 잠깐 저장하고 최신으로 유지합니다(경로는 저장하지 않음).
 */
const API = 'https://dapi.kakao.com';

export class KakaoApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function isKakaoLocalConfigured() {
  return Boolean(kakaoEnv().restApiKey);
}

async function get<T>(path: string, params: Record<string, string | number | undefined>): Promise<T> {
  const key = kakaoEnv().restApiKey;
  if (!key) throw new KakaoApiError('KAKAO_REST_API_KEY가 없습니다', 0);
  const url = new URL(path, API);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    headers: { Authorization: `KakaoAK ${key}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new KakaoApiError(`카카오 ${res.status}: ${json?.message ?? json?.msg ?? res.statusText}`, res.status);
  return json as T;
}

// ── 장소 검색 ───────────────────────────────────────────────

export type KakaoDocument = {
  id: string;
  place_name: string;
  category_name: string;
  category_group_code: string;
  category_group_name: string;
  phone: string;
  address_name: string;
  road_address_name: string;
  x: string;
  y: string;
  place_url: string;
  distance?: string;
};

/** 카카오 검색 결과 한 줄 → 공통 장소 형식 */
export function fromKakao(d: KakaoDocument, city?: string | null): Place {
  return {
    provider: 'kakao',
    providerPlaceId: d.id,
    name: d.place_name,
    nameLocal: null,
    category: kakaoCategory(d.category_group_code, d.category_name),
    categoryDetail: d.category_name || null,
    address: d.road_address_name || d.address_name || null,
    location: { lat: Number(d.y), lng: Number(d.x) },
    phone: d.phone || null,
    url: d.place_url || `https://place.map.kakao.com/${d.id}`,
    openingHours: null, // 카카오 검색엔 영업시간이 없음 → TourAPI(2.4)로 채움
    isDomestic: true,
    city: city ?? null,
  };
}

export type KakaoSearchOptions = {
  /** 이 근처 우선(반경 radiusM 안만) */
  near?: LatLng;
  radiusM?: number;
  /** FD6 음식점, CE7 카페, AT4 관광명소, AD5 숙박 등 */
  categoryGroupCode?: string;
  /** 1~15, 기본 15 */
  size?: number;
  page?: number;
  sort?: 'accuracy' | 'distance';
};

/** 키워드로 장소 검색. 결과는 검색 순서 그대로 */
export async function searchKakaoPlaces(query: string, opts: KakaoSearchOptions = {}) {
  const r = await get<{ documents: KakaoDocument[]; meta: { total_count: number; is_end: boolean } }>(
    '/v2/local/search/keyword.json',
    {
      query,
      category_group_code: opts.categoryGroupCode,
      x: opts.near?.lng,
      y: opts.near?.lat,
      radius: opts.near ? Math.min(20_000, opts.radiusM ?? 20_000) : undefined,
      size: opts.size ?? 15,
      page: opts.page,
      sort: opts.sort,
    },
  );
  return { documents: r.documents ?? [], total: r.meta?.total_count ?? 0 };
}

// ── 경로 ───────────────────────────────────────────────────

type KakaoTransitResponse = {
  status: string;
  properties?: { landingURL?: string };
  routes?: Array<{
    properties: { type: string; totalDistance: number; totalTime: number; transfers: number; fare?: { value?: number } };
    steps: Array<{
      properties: {
        guidance?: string;
        type: 'BUS' | 'SUBWAY' | 'WALKING' | string;
        distance: number;
        time: number;
        stops?: Array<{ name: string }>;
        vehicles?: Array<{ name: string; type?: string }>;
      };
      path?: { points?: Array<[number, number]> };
    }>;
  }>;
};

/** 대중교통 경로(첫 번째 = 카카오 추천). 경로가 없으면 NoRouteError */
export async function kakaoTransitRoute(from: LatLng, to: LatLng, names?: { from?: string; to?: string }): Promise<RouteLeg> {
  const r = await get<KakaoTransitResponse>('/v2/routing/publictraffic', {
    start_x: from.lng,
    start_y: from.lat,
    end_x: to.lng,
    end_y: to.lat,
    s_name: names?.from,
    e_name: names?.to,
  });
  return parseKakaoTransit(r);
}

export function parseKakaoTransit(r: KakaoTransitResponse): RouteLeg {
  if (r.status !== 'OK' || !r.routes?.length) throw new NoRouteError(`카카오 대중교통 경로 없음(${r.status})`);
  const route = r.routes[0];
  const steps: RouteStep[] = route.steps.map((s) => {
    const p = s.properties;
    const mode: RouteStep['mode'] = p.type === 'BUS' ? 'bus' : p.type === 'SUBWAY' ? 'subway' : p.type === 'WALKING' ? 'walk' : 'other';
    const stops = p.stops ?? [];
    return {
      mode,
      line: p.vehicles?.length ? p.vehicles.map((v) => (v.type ? `${v.type} ${v.name}` : v.name)).join(', ') : null,
      from: stops[0]?.name ?? null,
      to: stops.length > 1 ? stops[stops.length - 1].name : null,
      durationSec: p.time,
      distanceM: p.distance,
      guidance: p.guidance ?? null,
    };
  });
  const path = route.steps.flatMap((s) => s.path?.points ?? []);
  const fare = route.properties.fare?.value;
  return {
    mode: 'transit',
    durationSec: route.properties.totalTime,
    distanceM: route.properties.totalDistance,
    fare: typeof fare === 'number' ? { amount: fare, currency: 'KRW' } : null,
    transfers: route.properties.transfers,
    steps,
    source: 'kakao',
    mapUrl: r.properties?.landingURL ?? null,
    path: path.length ? path : null,
  };
}

type KakaoWalkResponse = {
  status: string;
  route?: {
    properties: { totalDistance: number; totalTime: number; landingUrl?: string };
    legs: Array<{ steps: Array<{ properties: { distance: number; time: number; guidance?: string }; path?: { points?: Array<[number, number]> } }> }>;
  };
};

/** 도보 경로. 경로가 없거나 너무 멀면 NoRouteError */
export async function kakaoWalkRoute(from: LatLng, to: LatLng, names?: { from?: string; to?: string }): Promise<RouteLeg> {
  const r = await get<KakaoWalkResponse>('/v2/routing/walk', {
    start_x: from.lng,
    start_y: from.lat,
    end_x: to.lng,
    end_y: to.lat,
    s_name: names?.from,
    e_name: names?.to,
  });
  return parseKakaoWalk(r);
}

export function parseKakaoWalk(r: KakaoWalkResponse): RouteLeg {
  if (r.status !== 'OK' || !r.route) throw new NoRouteError(`카카오 도보 경로 없음(${r.status})`);
  const steps = r.route.legs.flatMap((l) => l.steps);
  const path = steps.flatMap((s) => s.path?.points ?? []);
  return {
    mode: 'walk',
    durationSec: r.route.properties.totalTime,
    distanceM: r.route.properties.totalDistance,
    fare: null,
    transfers: 0,
    steps: [{ mode: 'walk', durationSec: r.route.properties.totalTime, distanceM: r.route.properties.totalDistance }],
    source: 'kakao',
    mapUrl: r.route.properties.landingUrl ?? null,
    path: path.length ? path : null,
  };
}

// ── 자동차 길찾기 (카카오모빌리티, WBS 3.5) ────────────────────

/**
 * 렌터카·택시 여행의 국내 차량 경로. 같은 REST API 키, 하루 1만 건 무료(초과 건당 8원).
 * 문서: https://developers.kakaomobility.com/docs/navi-api/directions/
 * 응답에 택시 요금·통행료가 같이 와서 택시 여행은 그 요금을 씁니다(2026-12-08·12-14 호출로 확인).
 */
const NAVI_API = 'https://apis-navi.kakaomobility.com/v1/directions';

export type KakaoCarResponse = {
  routes?: Array<{
    result_code: number;
    result_msg?: string;
    summary?: { distance: number; duration: number; fare?: { taxi?: number; toll?: number } };
  }>;
};

export async function kakaoCarRoute(from: LatLng, to: LatLng, opts: { taxi: boolean }): Promise<RouteLeg> {
  const key = kakaoEnv().restApiKey;
  if (!key) throw new KakaoApiError('KAKAO_REST_API_KEY가 없습니다', 0);
  const url = new URL(NAVI_API);
  url.searchParams.set('origin', `${from.lng},${from.lat}`);
  url.searchParams.set('destination', `${to.lng},${to.lat}`);
  url.searchParams.set('summary', 'true');
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new KakaoApiError(`카카오모빌리티 ${res.status}: ${json?.msg ?? json?.message ?? res.statusText}`, res.status);
  const leg = parseKakaoCar(json as KakaoCarResponse, opts);
  leg.mapUrl = `https://map.kakao.com/link/by/car/${encodeURIComponent('출발')},${from.lat},${from.lng}/${encodeURIComponent('도착')},${to.lat},${to.lng}`;
  return leg;
}

/** taxi: 택시 여행이면 카카오 택시 요금, 렌터카면 통행료만(있을 때) */
export function parseKakaoCar(r: KakaoCarResponse, opts: { taxi: boolean }): RouteLeg {
  const route = r.routes?.[0];
  if (!route || route.result_code !== 0 || !route.summary) throw new NoRouteError(`카카오 자동차 경로 없음(${route?.result_code ?? '-'} ${route?.result_msg ?? ''})`);
  const { distance, duration, fare } = route.summary;
  const amount = opts.taxi ? fare?.taxi : fare?.toll;
  return {
    mode: 'drive',
    durationSec: duration,
    distanceM: distance,
    fare: amount ? { amount, currency: 'KRW' } : null,
    transfers: 0,
    steps: [{ mode: 'car', line: opts.taxi ? '택시' : '차량', durationSec: duration, distanceM: distance }],
    source: 'kakao',
  };
}
