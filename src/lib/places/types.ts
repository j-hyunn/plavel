/**
 * 공통 장소 형식 (WBS 2.1)
 * 국내는 카카오, 해외는 구글에서 장소를 찾지만, 일정·화면·검증 코드는 이 한 가지 모양만 다룹니다.
 * 변환은 kakao.ts(fromKakao), google.ts(fromGoogle), db.ts(fromPlaceRow/toPlaceRow)에 있습니다.
 */

export type PlaceProvider = 'kakao' | 'google' | 'tour_api';

/** 유튜브 추출(Gemini)과 같은 분류. 카카오·구글 분류는 이 중 하나로 줄입니다. */
export const PLACE_CATEGORIES = ['관광지', '식당', '카페', '쇼핑', '숙소', '교통', '기타'] as const;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export type LatLng = { lat: number; lng: number };

/** 요일: 0=일 1=월 … 6=토 (JavaScript Date.getDay와 같음) */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * 영업시간. open·close는 "HHMM"(24시간, 현지 시각). 자정을 넘기면 close가 open보다 작습니다(예: 1800→0200).
 * periods가 비어 있고 text만 있으면 "형식은 못 읽었지만 원문은 있음" → 화면엔 원문 + "방문 전 확인".
 */
export type OpeningHours = {
  periods: Array<{ day: Weekday; open: string; close: string }>;
  /** 쉬는 요일(정기 휴무) */
  closedDays?: Weekday[];
  /** 원문(사람이 읽는 그대로). 예: "09:00~18:00 (입장 마감 17:00)" */
  text?: string[];
  /** 24시간 영업 */
  alwaysOpen?: boolean;
  source: 'google' | 'tour_api';
};

export type Place = {
  provider: PlaceProvider;
  /** 공급자 쪽 장소 ID(카카오 id, 구글 place id, TourAPI contentid) */
  providerPlaceId: string;
  /** 화면에 보일 이름(한국어 우선) */
  name: string;
  /** 현지 표기(해외 장소의 원어 이름 등) */
  nameLocal?: string | null;
  category: PlaceCategory;
  /** 공급자 원래 분류 문자열. 예: "음식점 > 한식 > 해장국" */
  categoryDetail?: string | null;
  address?: string | null;
  location: LatLng;
  phone?: string | null;
  /** 공급자 상세 페이지(카카오맵·구글 지도) */
  url?: string | null;
  /** 구글만: 평점·리뷰 수·가격대(0~4) */
  rating?: number | null;
  ratingCount?: number | null;
  priceLevel?: number | null;
  /** null = 정보 없음 → "방문 전 확인" */
  openingHours?: OpeningHours | null;
  /** 구글만: 1인 가격대(현지 통화). 예: 1000~2000 JPY. max가 null이면 "min 이상". 약관상 DB에 저장하지 않음 */
  priceRange?: { min: number; max: number | null; currency: string } | null;
  /** 국내 TourAPI만: 어른 1명 입장료(원, 무료면 0)와 원문. undefined = 아직 안 찾아봄, null = 찾아봤지만 못 읽음 */
  entranceFee?: { amount: number; currency: string; text: string } | null;
  isDomestic: boolean;
  /** 수집 도시(제주·도쿄 등). 우리 쪽 분류 */
  city?: string | null;
};

/** 두 장소 사이 이동 한 구간 */
export type RouteMode = 'walk' | 'transit' | 'drive';

export type RouteStep = {
  /** car: 택시·그랩 등 차로 가는 구간 */
  mode: 'walk' | 'bus' | 'subway' | 'rail' | 'ferry' | 'car' | 'other';
  /** 노선 이름. 예: "마을 76", "JR 야마노테선" */
  line?: string | null;
  from?: string | null;
  to?: string | null;
  durationSec: number;
  distanceM: number;
  /** 안내 문구(공급자 원문) */
  guidance?: string | null;
};

export type RouteLeg = {
  mode: RouteMode;
  durationSec: number;
  distanceM: number;
  /**
   * 요금(원 또는 현지 통화). 대중교통은 1인, 택시는 차 한 대. 모르면 null.
   * estimated: 요금표로 계산한 추정값(해외 택시·그랩, taxi.ts)
   */
  fare?: { amount: number; currency: string; estimated?: boolean } | null;
  transfers?: number | null;
  steps: RouteStep[];
  /**
   * 어디서 나온 값인지.
   * computed: 1km 미만이라 직선거리로 계산(API 호출 안 함) · estimate: API가 경로를 못 줘서 직선거리로 추정
   */
  source: 'kakao' | 'google' | 'computed' | 'estimate';
  /** 지도 앱에서 열 주소 */
  mapUrl?: string | null;
  /** 지도에 그릴 선([lng, lat] 쌍) 또는 구글 encoded polyline */
  path?: Array<[number, number]> | null;
  encodedPolyline?: string | null;
  /** 경로 API 대신 다른 방법을 쓴 이유(로그·확인용) */
  fallbackReason?: string | null;
  /** 이 구간을 정하려고 부른 경로 API 수(원가 계산용). 계산만 했으면 0 */
  apiCalls?: number;
};
