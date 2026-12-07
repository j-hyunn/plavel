import 'server-only';
import { serverEnv } from '@/lib/env';
import { parseTourHours } from './hours';
import { pickBest } from './match';
import type { OpeningHours, Place } from './types';

/**
 * 한국관광공사 TourAPI 4.0 (국문 관광정보 KorService2) — 국내 장소 영업시간 (WBS 2.4)
 * 카카오 장소 검색엔 영업시간이 없어서, 같은 장소를 TourAPI에서 찾아 이용시간·쉬는 날을 붙입니다.
 * 키: 공공데이터포털 "한국관광공사_국문 관광정보 서비스_GW" 활용 신청 → 일반 인증키(Decoding) → TOUR_API_KEY.
 * 키가 없으면 영업시간은 비어 있고 화면엔 "방문 전 확인"으로 보입니다.
 */
const API = 'https://apis.data.go.kr/B551011/KorService2';

export class TourApiError extends Error {}

export function isTourApiConfigured() {
  return Boolean(serverEnv().tourApiKey);
}

/** 공공데이터포털 키는 인코딩된 것(%2B…)과 안 된 것 두 가지라 둘 다 받습니다. */
function serviceKey() {
  const k = serverEnv().tourApiKey;
  if (!k) throw new TourApiError('TOUR_API_KEY가 없습니다');
  return k.includes('%') ? decodeURIComponent(k) : k;
}

type TourItem = Record<string, string | number | undefined>;

async function get(op: string, params: Record<string, string | number | undefined>): Promise<TourItem[]> {
  const url = new URL(`${API}/${op}`);
  url.searchParams.set('serviceKey', serviceKey());
  url.searchParams.set('MobileOS', 'ETC');
  url.searchParams.set('MobileApp', 'Plavel');
  url.searchParams.set('_type', 'json');
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let json: { response?: { header?: { resultCode?: string; resultMsg?: string }; body?: { items?: { item?: TourItem | TourItem[] } | '' } } };
  try {
    json = JSON.parse(text);
  } catch {
    // 키 오류 등은 JSON 대신 XML로 옵니다(예: SERVICE_KEY_IS_NOT_REGISTERED_ERROR)
    const msg = /<returnAuthMsg>(.*?)<\/returnAuthMsg>/.exec(text)?.[1] ?? text.slice(0, 200);
    throw new TourApiError(`TourAPI ${res.status}: ${msg}`);
  }
  const header = json.response?.header;
  if (header?.resultCode && header.resultCode !== '0000') throw new TourApiError(`TourAPI ${header.resultCode}: ${header.resultMsg}`);
  const items = json.response?.body?.items;
  if (!items || typeof items === 'string' || !items.item) return [];
  return Array.isArray(items.item) ? items.item : [items.item];
}

/** 콘텐츠 종류별 이용시간·쉬는 날 필드 이름 */
const INTRO_FIELDS: Record<string, [string, string]> = {
  '12': ['usetime', 'restdate'], // 관광지
  '14': ['usetimeculture', 'restdateculture'], // 문화시설
  '28': ['usetimeleports', 'restdateleports'], // 레포츠
  '38': ['opentime', 'restdateshopping'], // 쇼핑
  '39': ['opentimefood', 'restdatefood'], // 음식점
};

export type TourMatch = { contentId: string; contentTypeId: string; title: string; score: number };

/** 카카오 장소와 같은 곳을 TourAPI에서 찾습니다(좌표 300m 안 + 이름 비교). 못 찾으면 null */
export async function findTourPlace(place: Pick<Place, 'name' | 'location' | 'category'>): Promise<TourMatch | null> {
  const items = await get('locationBasedList2', {
    mapX: place.location.lng,
    mapY: place.location.lat,
    radius: 300,
    arrange: 'E', // 가까운 순
    numOfRows: 20,
    pageNo: 1,
  });
  const candidates = items
    .filter((it) => String(it.contenttypeid) in INTRO_FIELDS)
    .map((it, rank) => ({ item: it, name: String(it.title ?? ''), category: place.category, rank }));
  const pick = pickBest([place.name], place.category, candidates);
  if (!pick.ok) return null;
  return {
    contentId: String(pick.item.contentid),
    contentTypeId: String(pick.item.contenttypeid),
    title: String(pick.item.title ?? ''),
    score: pick.score,
  };
}

/** TourAPI 소개 정보에서 영업시간 읽기 */
export async function getTourOpeningHours(contentId: string, contentTypeId: string): Promise<OpeningHours | null> {
  const fields = INTRO_FIELDS[contentTypeId];
  if (!fields) return null;
  const [item] = await get('detailIntro2', { contentId, contentTypeId });
  if (!item) return null;
  return parseTourHours(item[fields[0]] as string | undefined, item[fields[1]] as string | undefined);
}

/**
 * 국내 장소에 영업시간 붙이기. 결과는 { hours, tour } — hours가 null이면 "방문 전 확인".
 * 키가 없거나 TourAPI에 없는 곳이면 hours null.
 */
export async function lookupDomesticHours(place: Pick<Place, 'name' | 'location' | 'category'>) {
  if (!isTourApiConfigured()) return { hours: null, tour: null };
  const tour = await findTourPlace(place);
  if (!tour) return { hours: null, tour: null };
  return { hours: await getTourOpeningHours(tour.contentId, tour.contentTypeId), tour };
}
