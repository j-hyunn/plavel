/**
 * 도시 간 이동 예상 요금·시간표 (WBS 2주차, 결정 1: ODsay 대신 이 표로 "예상"만 보여 줌)
 *
 * - 서울 출발 기준 주요 여행지까지 KTX·고속버스 성인 1명 편도 요금과 소요시간.
 *   반대 방향(여행지 → 서울)도 같은 요금·시간으로 봅니다(실제로도 요금은 같고 시간은 몇 분 차이).
 * - 화면엔 "예상"으로 표시하고, 실제 시각·좌석은 예매 링크(코레일·고속버스통합예매)로 넘깁니다.
 *   도착 시간은 칩으로 사용자에게 물어봅니다(결정 1).
 * - 표에 없는 구간(지방 ↔ 지방, 인천·경기 출발)은 빈 배열 → 화면엔 "예매 사이트에서 확인".
 *
 * 출처와 확인 날짜는 INTERCITY_SOURCES. 값을 고칠 땐 docs/intercity-fares.md도 같이 고칩니다.
 */

export type IntercityMode = 'ktx' | 'express_bus';

export type IntercityRoute = {
  /** 여행지(우리 쪽 도시 이름, cities.ts와 같은 이름) */
  city: string;
  mode: IntercityMode;
  /** 서울 쪽 출발역·터미널 */
  from: string;
  /** 여행지 쪽 도착역·터미널 */
  to: string;
  /**
   * 대표 요금(원, 성인 편도). KTX는 일반실, 고속버스는 우등(가장 많이 다니는 등급, 우등이 없으면 있는 등급).
   */
  fare: number;
  /** 고속버스만: 등급별 요금 범위(일반 고속 ~ 프리미엄). 심야 할증 제외 */
  fareRange?: { min: number; max: number };
  /** 대표 소요시간(분). KTX는 시간표의 중간값, 고속버스는 고속버스통합예매의 소요 예상 */
  durationMin: number;
  /** KTX만: 가장 빠른 열차 소요(분) */
  fastestMin?: number;
  /** 하루 운행 편수. KTX는 "매일" 운행만 센 값(요일 한정 열차는 뺌), 고속버스는 평일(화) 하루 전체 */
  dailyTrips: number;
  /** 첫차·막차 출발 시각("HH:MM", 24:00은 자정 출발) */
  firstDeparture: string;
  lastDeparture: string;
  /** 화면·검토용 참고 */
  note?: string;
};

export const INTERCITY_CHECKED_AT = '2026-12-08';

export const INTERCITY_SOURCES = {
  ktxFare: {
    name: '코레일 KTX 운임표(2026. 9. 1. 기준)',
    url: 'https://www.korail.com/ticket/reserve/train-timeTable',
    note: '고속철도 통합(2026.9)으로 3년간 평균 10% 할인된 운임. 수서 출발도 KTX로 통합되어 같은 표에 있음',
  },
  ktxTimetable: {
    name: '코레일 KTX 시간표(2026. 11. 1. 기준)',
    url: 'https://www.korail.com/ticket/reserve/train-timeTable',
  },
  expressBus: {
    name: '고속버스통합예매 시간표조회(2026-12-15 화요일 배차로 조회)',
    url: 'https://www.kobus.co.kr/oprninf/alcninqr/oprnAlcnPage.do',
  },
} as const;

/** 예매 링크(제휴 없이 첫 화면). 실제 시각·좌석·할인은 여기서 확인 */
export const INTERCITY_BOOKING_URL: Record<IntercityMode, string> = {
  ktx: 'https://www.korail.com/ticket/search/general',
  express_bus: 'https://www.kobus.co.kr/main.do',
};

const SEOUL_GB = '서울고속버스터미널(경부)';
const CENTRAL = '센트럴시티터미널';
const DONG_SEOUL = '동서울터미널';

const ktx = (
  city: string, from: string, to: string, fare: number,
  durationMin: number, fastestMin: number, dailyTrips: number,
  firstDeparture: string, lastDeparture: string, note?: string,
): IntercityRoute => ({ city, mode: 'ktx', from, to, fare, durationMin, fastestMin, dailyTrips, firstDeparture, lastDeparture, ...(note ? { note } : {}) });

/** fares: [일반 고속, 우등, 프리미엄] 중 있는 것(없으면 null) */
const bus = (
  city: string, from: string, to: string,
  fares: [number | null, number | null, number | null],
  durationMin: number, dailyTrips: number,
  firstDeparture: string, lastDeparture: string, note?: string,
): IntercityRoute => {
  const [general, deluxe, premium] = fares;
  const have = fares.filter((f): f is number => f != null);
  return {
    city, mode: 'express_bus', from, to,
    fare: deluxe ?? general ?? premium ?? 0,
    fareRange: { min: Math.min(...have), max: Math.max(...have) },
    durationMin, dailyTrips, firstDeparture, lastDeparture,
    ...(note ? { note } : {}),
  };
};

export const INTERCITY_ROUTES: IntercityRoute[] = [
  // ── KTX (코레일 운임표 2026.9.1 · 시간표 2026.11.1, 하행 기준)
  ktx('부산', '서울역', '부산역', 54400, 164, 138, 49, '05:13', '22:49'),
  ktx('부산', '수서역', '부산역', 52900, 156, 131, 29, '05:30', '22:40'),
  ktx('대구', '서울역', '동대구역', 39000, 115, 98, 50, '05:13', '22:58'),
  ktx('대구', '수서역', '동대구역', 37500, 108, 91, 29, '05:30', '22:40'),
  ktx('경주', '서울역', '경주역', 44500, 134, 118, 22, '05:13', '21:33'),
  ktx('경주', '수서역', '경주역', 42900, 126, 112, 16, '05:30', '21:00'),
  ktx('경주', '청량리역', '경주역', 42900, 166, 154, 9, '05:40', '19:00', 'KTX-이음(중앙선)'),
  ktx('울산', '서울역', '울산역', 48400, 143, 129, 35, '05:13', '22:28', '울산역은 시내에서 떨어져 있음'),
  ktx('울산', '수서역', '울산역', 47000, 138, 122, 21, '05:30', '21:28', '울산역은 시내에서 떨어져 있음'),
  ktx('대전', '서울역', '대전역', 21600, 67, 54, 51, '05:13', '23:28'),
  ktx('대전', '수서역', '대전역', 20100, 60, 47, 29, '05:30', '22:40'),
  ktx('포항', '서울역', '포항역', 48800, 146, 135, 14, '05:03', '22:18'),
  ktx('포항', '수서역', '포항역', 47400, 145, 138, 4, '06:30', '18:37'),
  ktx('진주', '서울역', '진주역', 53100, 216, 202, 9, '05:03', '20:38'),
  ktx('진주', '수서역', '진주역', 51500, 215, 204, 4, '06:54', '19:24'),
  ktx('창원', '서울역', '창원중앙역', 47400, 178, 165, 12, '05:03', '20:38'),
  ktx('창원', '수서역', '창원중앙역', 45900, 175, 168, 4, '06:54', '19:24'),
  ktx('광주', '용산역', '광주송정역', 42000, 121, 96, 25, '05:08', '22:23'),
  ktx('광주', '수서역', '광주송정역', 40900, 110, 96, 19, '05:08', '22:55'),
  ktx('목포', '용산역', '목포역', 48000, 155, 142, 18, '05:08', '21:18'),
  ktx('목포', '수서역', '목포역', 46800, 150, 140, 10, '05:08', '21:08'),
  ktx('공주', '용산역', '공주역', 22800, 64, 59, 10, '05:08', '21:18', '공주역은 시내에서 약 20km'),
  ktx('공주', '수서역', '공주역', 21600, 61, 53, 9, '05:38', '21:08', '공주역은 시내에서 약 20km'),
  ktx('전주', '용산역', '전주역', 31600, 103, 88, 18, '05:08', '21:48'),
  ktx('전주', '수서역', '전주역', 30400, 105, 103, 4, '06:39', '19:08'),
  ktx('남원', '용산역', '남원역', 36400, 130, 115, 17, '05:08', '21:48'),
  ktx('구례', '용산역', '구례구역', 39800, 154, 140, 7, '05:08', '18:48'),
  ktx('순천', '용산역', '순천역', 42300, 164, 146, 17, '05:08', '21:48'),
  ktx('순천', '수서역', '순천역', 41200, 168, 161, 4, '06:39', '19:08'),
  ktx('여수', '용산역', '여수엑스포역', 45400, 186, 168, 17, '05:08', '21:48'),
  ktx('여수', '수서역', '여수엑스포역', 44200, 187, 183, 4, '06:39', '19:08'),
  ktx('강릉', '서울역', '강릉역', 27600, 123, 111, 14, '05:06', '22:14', 'KTX-이음. 청량리~서원주 속도 향상 뒤 오를 예정(코레일 표: 청량리→강릉 26,000→29,200)'),
  ktx('강릉', '청량리역', '강릉역', 26000, 98, 87, 16, '05:27', '22:35', 'KTX-이음. 청량리~서원주 속도 향상 뒤 오를 예정(29,200)'),
  ktx('평창', '청량리역', '진부(오대산)역', 20300, 82, 73, 10, '06:01', '22:35', 'KTX-이음'),
  ktx('정동진', '청량리역', '정동진역', 26700, 108, 103, 5, '07:05', '20:11', 'KTX-이음'),
  ktx('동해', '청량리역', '동해역', 29700, 136, 131, 5, '07:05', '20:11', 'KTX-이음'),
  ktx('원주', '청량리역', '원주역', 10100, 56, 50, 10, '05:40', '21:52', 'KTX-이음(중앙선)'),
  ktx('제천', '청량리역', '제천역', 15400, 73, 67, 10, '05:40', '21:52', 'KTX-이음(중앙선)'),
  ktx('단양', '청량리역', '단양역', 18600, 89, 81, 6, '05:40', '19:00', 'KTX-이음(중앙선)'),
  ktx('영주', '청량리역', '영주역', 23300, 102, 95, 10, '05:40', '21:52', 'KTX-이음(중앙선)'),
  ktx('안동', '청량리역', '안동역', 27700, 116, 110, 10, '05:40', '21:52', 'KTX-이음(중앙선)'),

  // ── 고속버스 (고속버스통합예매, 2026-12-15 화요일 배차) [일반 고속, 우등, 프리미엄]
  bus('부산', SEOUL_GB, '부산종합버스터미널', [29100, 43300, 56200], 240, 32, '01:00', '24:00'),
  bus('부산', DONG_SEOUL, '부산종합버스터미널', [null, 43500, null], 255, 3, '07:30', '15:00'),
  bus('대구', SEOUL_GB, '동대구터미널', [22100, 32700, 42500], 210, 31, '00:30', '23:10'),
  bus('경주', SEOUL_GB, '경주고속버스터미널', [24700, 36700, 47700], 210, 11, '06:50', '22:00'),
  bus('울산', SEOUL_GB, '울산고속버스터미널', [null, 41700, 54200], 250, 9, '06:30', '22:00'),
  bus('포항', SEOUL_GB, '포항고속버스터미널', [25300, 37500, 48700], 220, 26, '01:00', '24:00'),
  bus('대전', SEOUL_GB, '대전복합터미널', [12400, 18100, 23500], 120, 63, '06:00', '24:00'),
  bus('진주', SEOUL_GB, '진주고속버스터미널', [null, 37600, 48800], 225, 35, '00:10', '23:00'),
  bus('통영', SEOUL_GB, '통영종합버스터미널', [null, 42200, 54900], 250, 15, '07:00', '23:00'),
  bus('광주', CENTRAL, '광주종합버스터미널(유·스퀘어)', [22700, 33500, 43500], 200, 66, '00:45', '23:50'),
  bus('목포', CENTRAL, '목포종합버스터미널', [null, 39200, 50900], 230, 14, '06:00', '23:55'),
  bus('전주', CENTRAL, '전주고속버스터미널', [16400, 23900, 31000], 160, 90, '05:30', '24:00'),
  bus('군산', CENTRAL, '군산고속버스터미널', [16400, 23900, 31000], 150, 50, '06:00', '23:50'),
  bus('남원', CENTRAL, '남원고속버스터미널', [20400, 30000, null], 190, 7, '07:30', '20:40'),
  bus('담양', CENTRAL, '담양버스터미널', [25500, 33200, null], 230, 7, '07:00', '20:00'),
  bus('순천', CENTRAL, '순천종합버스터미널', [24800, 36700, 47700], 220, 15, '06:10', '23:10'),
  bus('여수', CENTRAL, '여수종합버스터미널', [null, 39600, 51400], 255, 11, '06:20', '23:00'),
  bus('구례', CENTRAL, '구례공영버스터미널', [null, 31900, 41500], 225, 2, '13:00', '16:30'),
  bus('완도', CENTRAL, '완도공용버스터미널', [null, 48000, 62400], 300, 2, '07:40', '15:50'),
  bus('해남', CENTRAL, '해남종합버스터미널', [null, 47800, 62100], 290, 5, '07:00', '19:30'),
  bus('보령', CENTRAL, '보령종합버스터미널', [14100, 20600, null], 130, 19, '06:00', '21:50', '대천해수욕장 쪽'),
  bus('태안', CENTRAL, '안면도버스터미널', [null, 20900, null], 140, 4, '07:40', '18:00', '안면도(꽃지 쪽)'),
  bus('공주', SEOUL_GB, '공주종합버스터미널', [10200, 14900, 19300], 90, 29, '06:45', '23:35'),
  bus('부여', SEOUL_GB, '부여시외버스터미널', [null, 20400, null], 120, 4, '09:40', '19:40'),
  bus('강릉', SEOUL_GB, '강릉고속버스터미널', [null, 26800, 34800], 170, 23, '06:00', '23:00'),
  bus('강릉', DONG_SEOUL, '강릉고속버스터미널', [null, 28500, 37000], 150, 12, '06:50', '22:10'),
  bus('속초', SEOUL_GB, '속초고속버스터미널', [18700, 24300, 31500], 140, 45, '06:00', '23:30'),
  bus('속초', DONG_SEOUL, '속초고속버스터미널', [null, 22800, 29600], 150, 15, '07:00', '20:30'),
  bus('양양', SEOUL_GB, '양양종합여객터미널', [16700, 21700, 28200], 120, 20, '06:30', '23:30'),
  bus('동해', SEOUL_GB, '동해종합버스터미널', [22900, 29700, 38600], 185, 17, '06:20', '22:30'),
  bus('삼척', SEOUL_GB, '삼척종합버스터미널', [25200, 32700, 42500], 210, 17, '06:20', '22:30'),
  bus('정선', SEOUL_GB, '정선시외버스터미널', [null, 27300, null], 180, 3, '07:00', '18:00'),
  bus('춘천', SEOUL_GB, '춘천시외버스터미널', [11000, null, null], 90, 10, '06:50', '21:00', '춘천은 ITX-청춘·전철이 더 흔함(이 표엔 없음)'),
  bus('원주', SEOUL_GB, '원주고속버스터미널', [9300, 13500, 17500], 90, 70, '06:00', '23:30'),
  bus('제천', SEOUL_GB, '제천고속버스터미널', [12700, 18600, 24100], 120, 18, '06:30', '21:00'),
  bus('안동', SEOUL_GB, '안동터미널', [null, 26800, 34900], 160, 14, '06:10', '22:00'),
  bus('영주', SEOUL_GB, '영주종합터미널', [null, 23200, null], 150, 13, '07:10', '20:40'),
  bus('영덕', SEOUL_GB, '영덕버스터미널', [null, 40100, null], 250, 2, '07:20', '14:40'),
  bus('울진', SEOUL_GB, '울진시외버스터미널', [null, 41600, null], 240, 2, '09:00', '14:30'),
];

/** 서울 쪽으로 보는 이름. 수도권(인천·경기) 출발은 아직 표에 없음 */
const SEOUL_NAMES = new Set(['서울', '서울특별시']);

export type IntercityLeg = IntercityRoute & {
  /** true면 여행지 → 서울(from·to가 뒤바뀐 방향) */
  reversed: boolean;
};

/**
 * 두 도시 사이 표에 있는 KTX·고속버스 구간(서울 ↔ 여행지만).
 * 반대 방향은 from·to를 바꿔서 돌려줍니다. 정렬: KTX 먼저, 같은 수단 안에선 하루 편수 많은 순.
 */
export function intercityRoutes(fromCity: string, toCity: string): IntercityLeg[] {
  let city: string;
  let reversed: boolean;
  if (SEOUL_NAMES.has(fromCity) && !SEOUL_NAMES.has(toCity)) {
    city = toCity;
    reversed = false;
  } else if (SEOUL_NAMES.has(toCity) && !SEOUL_NAMES.has(fromCity)) {
    city = fromCity;
    reversed = true;
  } else {
    return [];
  }
  return INTERCITY_ROUTES.filter((r) => r.city === city)
    .map((r) => (reversed ? { ...r, from: r.to, to: r.from, reversed } : { ...r, reversed }))
    .sort((a, b) => (a.mode === b.mode ? b.dailyTrips - a.dailyTrips : a.mode === 'ktx' ? -1 : 1));
}

/** 수단별 대표 하나(하루 편수가 가장 많은 구간). 일정 화면의 "KTX 약 5만 4천 원 · 2시간 44분" 같은 한 줄용 */
export function intercityEstimate(fromCity: string, toCity: string): { ktx?: IntercityLeg; bus?: IntercityLeg } {
  const legs = intercityRoutes(fromCity, toCity);
  return {
    ktx: legs.find((l) => l.mode === 'ktx'),
    bus: legs.find((l) => l.mode === 'express_bus'),
  };
}

/** 표에 있는 여행지 목록(서울 제외) */
export function intercityCities(): string[] {
  return [...new Set(INTERCITY_ROUTES.map((r) => r.city))];
}
