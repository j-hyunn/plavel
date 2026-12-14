import 'server-only';
import { serverEnv } from '@/lib/env';
import { googleCategory, isGoogleRegion } from './category';
import { NoRouteError } from './geo';
import type { LatLng, OpeningHours, Place, RouteLeg, RouteStep, Weekday } from './types';

/**
 * 구글 장소 검색(Places API New)과 경로(Routes API) (WBS 2.3)
 * 키: 서버 전용 GOOGLE_MAPS_SERVER_KEY(Places API (New)·Routes API만 허용).
 * 요금은 가져오는 필드(X-Goog-FieldMask)로 정해집니다. 필드는 꼭 필요한 것만 적습니다.
 * 구글 약관상 장기 저장은 장소 ID만 됩니다(좌표는 30일). 이름·평점·영업시간은 필요할 때 다시 받아 씁니다.
 */
const PLACES = 'https://places.googleapis.com/v1';
const ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';

export class GoogleApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function isGooglePlacesConfigured() {
  return Boolean(serverEnv().googleMapsServerKey);
}

async function post<T>(url: string, body: unknown, fieldMask: string): Promise<T> {
  const key = serverEnv().googleMapsServerKey;
  if (!key) throw new GoogleApiError('GOOGLE_MAPS_SERVER_KEY가 없습니다', 0);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fieldMask },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleApiError(`구글 ${res.status}: ${json?.error?.message ?? res.statusText}`, res.status);
  return json as T;
}

// ── 장소 ───────────────────────────────────────────────────

type GoogleMoney = { currencyCode?: string; units?: string; nanos?: number };

export type GooglePlace = {
  id: string;
  displayName?: { text: string; languageCode?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  types?: string[];
  primaryType?: string;
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  /** 1인 가격대. endPrice가 없으면 "startPrice 이상" */
  priceRange?: { startPrice?: GoogleMoney; endPrice?: GoogleMoney };
  nationalPhoneNumber?: string;
  regularOpeningHours?: {
    periods?: Array<{ open: { day: number; hour: number; minute: number }; close?: { day: number; hour: number; minute: number } }>;
    weekdayDescriptions?: string[];
  };
};

/**
 * 필드 묶음. 요금 등급(SKU)이 달라집니다(2026-12 기준 월 무료: Pro 5천 회, Enterprise 1천 회).
 * - basic(Text Search Pro): 연결·지도 표시용. 영상 속 장소 연결(2.6)에 씀
 * - full(Text Search Enterprise): 평점·영업시간·가격대(priceLevel·priceRange)까지. 일정 만들 때 7회 검색에 씀
 */
const BASIC = ['id', 'displayName', 'formattedAddress', 'location', 'types', 'primaryType', 'googleMapsUri'];
const FULL = [...BASIC, 'rating', 'userRatingCount', 'priceLevel', 'priceRange', 'regularOpeningHours', 'nationalPhoneNumber'];
export type GoogleFieldSet = 'basic' | 'full';
const fieldsOf = (set: GoogleFieldSet) => (set === 'full' ? FULL : BASIC);

const PRICE: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

const hhmm = (h: number, m: number) => `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}`;

export function googleOpeningHours(h: GooglePlace['regularOpeningHours']): OpeningHours | null {
  if (!h?.periods?.length) return h?.weekdayDescriptions?.length ? { periods: [], text: h.weekdayDescriptions, source: 'google' } : null;
  // 24시간: 일요일 0시에 열고 닫는 시각이 없음
  if (h.periods.length === 1 && !h.periods[0].close && h.periods[0].open.hour === 0 && h.periods[0].open.minute === 0) {
    return { periods: [], alwaysOpen: true, text: h.weekdayDescriptions, source: 'google' };
  }
  const periods = h.periods
    .filter((p) => p.close)
    .map((p) => ({ day: p.open.day as Weekday, open: hhmm(p.open.hour, p.open.minute), close: hhmm(p.close!.hour, p.close!.minute) }));
  const openDays = new Set(periods.map((p) => p.day));
  const closedDays = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter((d) => !openDays.has(d));
  return { periods, closedDays, text: h.weekdayDescriptions, source: 'google' };
}

const money = (m: GoogleMoney | undefined) => (m?.units != null || m?.nanos != null ? Number(m.units ?? 0) + (m.nanos ?? 0) / 1e9 : null);

/** 구글 가격대 → { min, max, currency }. 시작 값이 없으면 null (2026-12-14 확인: 시부야 라멘집 1,000~2,000엔) */
export function googlePriceRange(r: GooglePlace['priceRange']): Place['priceRange'] {
  const min = money(r?.startPrice);
  const currency = r?.startPrice?.currencyCode ?? r?.endPrice?.currencyCode;
  if (min == null || !currency) return null;
  const max = money(r?.endPrice);
  return { min, max: max != null && max >= min ? max : null, currency };
}

/** 구글 장소 → 공통 장소 형식 */
export function fromGoogle(p: GooglePlace, city?: string | null): Place {
  return {
    provider: 'google',
    providerPlaceId: p.id,
    name: p.displayName?.text ?? '',
    nameLocal: null,
    category: googleCategory(p.primaryType, p.types),
    // 지역 결과는 primaryType이 비어 와서 'region'으로 표시(isRegionPlace)
    categoryDetail: p.primaryType ?? (isGoogleRegion(p.primaryType, p.types) ? REGION_DETAIL : null),
    address: p.formattedAddress ?? null,
    location: { lat: p.location?.latitude ?? 0, lng: p.location?.longitude ?? 0 },
    phone: p.nationalPhoneNumber ?? null,
    url: p.googleMapsUri ?? `https://www.google.com/maps/place/?q=place_id:${p.id}`,
    rating: p.rating ?? null,
    ratingCount: p.userRatingCount ?? null,
    priceLevel: p.priceLevel ? (PRICE[p.priceLevel] ?? null) : null,
    priceRange: googlePriceRange(p.priceRange),
    openingHours: googleOpeningHours(p.regularOpeningHours),
    isDomestic: false,
    city: city ?? null,
  };
}

const REGION_DETAIL = 'region';

/** 구글이 지역(도시·동네)으로 준 결과인지. 예: 오사카 여행의 꼭 갈 곳 "교토" → "교토시" */
export function isRegionPlace(p: Pick<Place, 'provider' | 'categoryDetail'>): boolean {
  return p.provider === 'google' && p.categoryDetail === REGION_DETAIL;
}

export type GoogleSearchOptions = {
  near?: LatLng;
  /** 미터, 최대 50,000 */
  radiusM?: number;
  /** 예: 'restaurant' */
  includedType?: string;
  /** 1~20, 기본 10. 요금은 결과 수와 상관없이 호출 1회 */
  pageSize?: number;
  fields?: GoogleFieldSet;
};

/** 글자로 장소 검색(Text Search). 결과는 검색 순서 그대로 */
export async function searchGooglePlaces(textQuery: string, opts: GoogleSearchOptions = {}) {
  const fields = fieldsOf(opts.fields ?? 'basic');
  const body: Record<string, unknown> = { textQuery, languageCode: 'ko', pageSize: opts.pageSize ?? 10 };
  if (opts.near) {
    body.locationBias = {
      circle: { center: { latitude: opts.near.lat, longitude: opts.near.lng }, radius: Math.min(50_000, opts.radiusM ?? 30_000) },
    };
  }
  if (opts.includedType) body.includedType = opts.includedType;
  const r = await post<{ places?: GooglePlace[] }>(`${PLACES}/places:searchText`, body, fields.map((f) => `places.${f}`).join(','));
  return r.places ?? [];
}

/** 장소 하나 상세(유튜브 장소만 상세 조회, 품질 결정 2026-12-06) */
export async function getGooglePlace(placeId: string, fields: GoogleFieldSet = 'full') {
  const key = serverEnv().googleMapsServerKey;
  if (!key) throw new GoogleApiError('GOOGLE_MAPS_SERVER_KEY가 없습니다', 0);
  const res = await fetch(`${PLACES}/places/${encodeURIComponent(placeId)}?languageCode=ko`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fieldsOf(fields).join(',') },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleApiError(`구글 ${res.status}: ${json?.error?.message ?? res.statusText}`, res.status);
  return json as GooglePlace;
}

/**
 * 해외 일정 하나에 쓰는 장소 검색 횟수 규칙: 모두 7회 = 도시 3회 + 지역별 식당 4회(품질 결정 2026-12-06).
 * 일정 생성 코드가 검색 전에 take()로 한 칸씩 씁니다. 다 쓰면 false → 이미 찾은 후보·유튜브 장소로 채움.
 */
export class GoogleSearchBudget {
  private left: Record<'city' | 'restaurant', number>;
  constructor(limits: { city: number; restaurant: number } = { city: 3, restaurant: 4 }) {
    this.left = { ...limits };
  }
  take(kind: 'city' | 'restaurant') {
    if (this.left[kind] <= 0) return false;
    this.left[kind]--;
    return true;
  }
  remaining() {
    return { ...this.left, total: this.left.city + this.left.restaurant };
  }
}

// ── 경로 ───────────────────────────────────────────────────

type GoogleRoutesResponse = {
  routes?: Array<{
    duration?: string;
    distanceMeters?: number;
    polyline?: { encodedPolyline?: string };
    legs?: Array<{
      steps?: Array<{
        travelMode?: string;
        staticDuration?: string;
        distanceMeters?: number;
        transitDetails?: {
          stopDetails?: { departureStop?: { name?: string }; arrivalStop?: { name?: string } };
          transitLine?: { name?: string; nameShort?: string; vehicle?: { type?: string } };
        };
      }>;
    }>;
    travelAdvisory?: { transitFare?: { currencyCode?: string; units?: string; nanos?: number } };
  }>;
};

const ROUTE_FIELDS = [
  'routes.duration',
  'routes.distanceMeters',
  'routes.polyline.encodedPolyline',
  'routes.legs.steps.travelMode',
  'routes.legs.steps.staticDuration',
  'routes.legs.steps.distanceMeters',
  'routes.legs.steps.transitDetails.stopDetails.departureStop.name',
  'routes.legs.steps.transitDetails.stopDetails.arrivalStop.name',
  'routes.legs.steps.transitDetails.transitLine.name',
  'routes.legs.steps.transitDetails.transitLine.nameShort',
  'routes.legs.steps.transitDetails.transitLine.vehicle.type',
  'routes.travelAdvisory.transitFare',
].join(',');

const seconds = (d: string | undefined) => (d ? Math.round(Number.parseFloat(d)) : 0);

function vehicleMode(type: string | undefined): RouteStep['mode'] {
  switch (type) {
    case 'BUS':
    case 'INTERCITY_BUS':
    case 'TROLLEYBUS':
    case 'SHARE_TAXI':
      return 'bus';
    case 'SUBWAY':
    case 'METRO_RAIL':
    case 'TRAM':
    case 'MONORAIL':
    case 'LIGHT_RAIL':
      return 'subway';
    case 'RAIL':
    case 'HEAVY_RAIL':
    case 'COMMUTER_TRAIN':
    case 'HIGH_SPEED_TRAIN':
    case 'LONG_DISTANCE_TRAIN':
      return 'rail';
    case 'FERRY':
      return 'ferry';
    default:
      return 'other';
  }
}

export type GoogleRouteMode = 'transit' | 'walk' | 'drive';
const MODE_LABEL: Record<GoogleRouteMode, string> = { transit: '대중교통', walk: '도보', drive: '차량' };

export function parseGoogleRoute(r: GoogleRoutesResponse, mode: GoogleRouteMode): RouteLeg {
  const route = r.routes?.[0];
  if (!route) throw new NoRouteError(`구글 ${MODE_LABEL[mode]} 경로 없음`);
  if (mode === 'drive') {
    // 택시·그랩 기준. 차량 안내 단계(좌회전 등)는 필요 없어 한 단계로 묶습니다.
    const durationSec = seconds(route.duration);
    const distanceM = route.distanceMeters ?? 0;
    return {
      mode: 'drive',
      durationSec,
      distanceM,
      fare: null,
      transfers: 0,
      steps: [{ mode: 'car', line: '택시', durationSec, distanceM }],
      source: 'google',
      encodedPolyline: route.polyline?.encodedPolyline ?? null,
    };
  }
  const raw = route.legs?.flatMap((l) => l.steps ?? []) ?? [];
  // 연달아 걷는 작은 단계는 하나로 합칩니다.
  const steps: RouteStep[] = [];
  for (const s of raw) {
    const t = s.transitDetails;
    const step: RouteStep = t
      ? {
          mode: vehicleMode(t.transitLine?.vehicle?.type),
          line: t.transitLine?.nameShort || t.transitLine?.name || null,
          from: t.stopDetails?.departureStop?.name ?? null,
          to: t.stopDetails?.arrivalStop?.name ?? null,
          durationSec: seconds(s.staticDuration),
          distanceM: s.distanceMeters ?? 0,
        }
      : { mode: 'walk', durationSec: seconds(s.staticDuration), distanceM: s.distanceMeters ?? 0 };
    const prev = steps[steps.length - 1];
    if (step.mode === 'walk' && prev?.mode === 'walk') {
      prev.durationSec += step.durationSec;
      prev.distanceM += step.distanceM;
    } else steps.push(step);
  }
  const fare = route.travelAdvisory?.transitFare;
  const rides = steps.filter((s) => s.mode !== 'walk').length;
  return {
    // 대중교통으로 물었는데 걷기만 나오면(오사카 등) 걷기 구간으로
    mode: mode === 'transit' && rides === 0 ? 'walk' : mode,
    durationSec: seconds(route.duration),
    distanceM: route.distanceMeters ?? 0,
    fare: fare?.currencyCode
      ? { amount: Number(fare.units ?? 0) + (fare.nanos ?? 0) / 1e9, currency: fare.currencyCode }
      : null,
    transfers: mode === 'transit' ? Math.max(0, rides - 1) : 0,
    steps,
    source: 'google',
    encodedPolyline: route.polyline?.encodedPolyline ?? null,
  };
}

/**
 * 두 지점 사이 경로 한 구간. 구글 대중교통은 경유지를 못 넣어 구간마다 1회 호출합니다.
 * departureTime: 출발 시각(지금부터 100일 안). 없으면 지금 기준.
 */
export async function googleRoute(from: LatLng, to: LatLng, mode: GoogleRouteMode, departureTime?: Date): Promise<RouteLeg> {
  const body: Record<string, unknown> = {
    origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
    destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
    // DRIVE는 routingPreference를 안 넣어 교통 반영 없는 기본 등급(Essentials, 월 1만 건 무료)으로 부릅니다.
    travelMode: mode === 'transit' ? 'TRANSIT' : mode === 'drive' ? 'DRIVE' : 'WALK',
    languageCode: 'ko',
    computeAlternativeRoutes: false,
  };
  // 출발 시각은 대중교통 시간표에만. 차량·도보(교통 반영 없는 등급)에 넣으면 400("Timestamp cannot be set for TRAFFIC_UNAWARE")
  if (mode === 'transit' && departureTime && departureTime.getTime() > Date.now()) body.departureTime = departureTime.toISOString();
  const r = await post<GoogleRoutesResponse>(ROUTES, body, ROUTE_FIELDS);
  const leg = parseGoogleRoute(r, mode);
  leg.mapUrl = `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=${mode === 'transit' ? 'transit' : mode === 'drive' ? 'driving' : 'walking'}`;
  return leg;
}
