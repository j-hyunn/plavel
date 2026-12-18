/**
 * 1인 예산 추정 (WBS 3.5, PRD "예산표": 항공·숙소·교통·식비·입장료 항목별 1인 추정치).
 * AI가 아니라 코드가 표와 일정으로 계산하고, 입력 예산을 넘으면 경고와 줄일 방법을 하나 이상 냅니다(공통 통과 기준 8).
 * 예산은 다시 짜서 풀 문제가 아니라서(항공·숙소가 대부분) 일정을 다시 짜지 않습니다.
 *
 * - 항공·숙소는 표의 대략값이라 늘 "추정". 예산 탭(4.4)에서 실제 가격을 넣으면 그 항목만 바꿔 다시 계산합니다(override,
 *   일행 전체 금액). 넣은 값은 결과의 override에 남아 일정 수정·예산 다시 세기에도 이어집니다.
 *   (카카오·구글 장소 API엔 항공·객실 요금이 없고, TourAPI 객실 요금 칸은 비어 있는 곳이 많음. 2026-12-14 확인)
 * - 식비는 구글 가격대(priceRange, 해외 식당)가 있으면 그 값, 입장료는 TourAPI 입장료(국내)가 있으면 그 값. 없으면 표.
 * - KTX·고속버스는 intercity.ts 표(예상), 현지 교통은 경로 API 요금 + 없으면 표, 택시는 taxi.ts.
 * - 외화는 현지 통화 금액과 원화를 같이 둡니다(화면 원화 병기). 환율은 서버가 넣어 줌(exchange.ts, 없으면 대략값).
 * 표의 값·출처는 docs/budget.md. 고칠 땐 둘 다 고칩니다.
 * 브라우저에서도 씁니다. 서버 전용 코드를 넣지 마세요.
 */
import { cityInfo } from '@/lib/places/cities';
import { intercityEstimate } from '@/lib/places/intercity';
import { TAXI_SEATS } from '@/lib/places/taxi';
import { formatWon, needsFlight, type BudgetScope, type TripConditions } from './conditions';
import type { PlanDay, PlanItem } from './plan';
import type { TripSkeleton } from './skeleton';

export const BUDGET_CHECKED_AT = '2026-12-14';

// ── 표 (Claude 초안 2026-12-14, 제현 확인 전) ─────────────────────

/** 왕복 항공 성인 1명 이코노미 대략값(원). 출발 임박·성수기엔 더 비쌈 */
export const FLIGHT_KRW: Record<string, number> = {
  제주: 120_000, 부산: 140_000, 여수: 150_000,
  도쿄: 350_000, 오사카: 300_000, 후쿠오카: 250_000, 삿포로: 450_000, 오키나와: 350_000,
  타이베이: 330_000, 방콕: 450_000, 다낭: 400_000, 나트랑: 420_000, 세부: 400_000,
  홍콩: 350_000, 싱가포르: 550_000, 파리: 1_300_000, 괌: 500_000,
};
const FLIGHT_DOMESTIC_DEFAULT = 130_000;
const FLIGHT_OVERSEAS_DEFAULT = 500_000;

/** 3~4성 호텔 2인실 1박 대략값(원). 스타일별로 LODGING_STYLE 배수 */
export const HOTEL_ROOM_KRW: Record<string, number> = {
  KR: 130_000, JP: 160_000, TW: 120_000, TH: 90_000, VN: 80_000, PH: 90_000, HK: 180_000, SG: 250_000, FR: 250_000, GU: 250_000,
};
/** 도시별로 다른 곳만(나라 값보다 우선) */
export const HOTEL_ROOM_CITY_KRW: Record<string, number> = { 서울: 150_000, 제주: 140_000, 도쿄: 180_000, 오키나와: 170_000 };

/** 숙소 스타일 배수. perPerson이면 방이 아니라 1인(도미토리) */
export const LODGING_STYLE: Array<{ match: RegExp; label: string; factor: number; perPerson?: boolean }> = [
  { match: /게스트\s*하우스|호스텔|도미토리/, label: '게스트하우스·호스텔', factor: 0.25, perPerson: true },
  // 칩 답은 "가성비 호텔"(questions.ts). 예전엔 이 줄이 "비즈니스"만 봐서 일반 호텔로 계산하고 "비즈니스호텔로 바꾸면" 팁을 냈음(3.7 검수 8번)
  { match: /비즈니스|가성비|저렴|저가/, label: '가성비 호텔', factor: 0.75 },
  { match: /에어비앤비|아파트|민박|레지던스/, label: '숙소(집 빌리기)', factor: 0.8 },
  { match: /료칸/, label: '료칸', factor: 2.0 },
  { match: /리조트|가족/, label: '리조트·가족형', factor: 1.6 },
  { match: /부티크/, label: '부티크 호텔', factor: 1.3 },
  { match: /한옥/, label: '한옥', factor: 1.1 },
  { match: /펜션/, label: '펜션', factor: 1.0 },
];

type Local = { currency: string; amount: number };
/** 식사 1번·카페 1번 1인 대략값(현지 통화) */
export const MEAL: Record<string, { meal: number; cafe: number; currency: string }> = {
  KR: { meal: 13_000, cafe: 6_000, currency: 'KRW' },
  JP: { meal: 1_500, cafe: 650, currency: 'JPY' },
  TW: { meal: 250, cafe: 130, currency: 'TWD' },
  TH: { meal: 250, cafe: 110, currency: 'THB' },
  VN: { meal: 120_000, cafe: 50_000, currency: 'VND' },
  PH: { meal: 400, cafe: 180, currency: 'PHP' },
  HK: { meal: 120, cafe: 45, currency: 'HKD' },
  SG: { meal: 20, cafe: 7, currency: 'SGD' },
  FR: { meal: 28, cafe: 6, currency: 'EUR' },
  GU: { meal: 25, cafe: 7, currency: 'USD' },
};
/** 아침은 식당 1번의 이만큼(숙박한 다음 날마다) */
const BREAKFAST_FACTOR = 0.6;
/** 구글 가격대(0~4) 배수 */
const PRICE_LEVEL_FACTOR = [0.6, 0.8, 1, 1.6, 2.5];

/** 입장료가 드는 관광지 1곳 1인 대략값(현지 통화). 이름·세부 분류가 PAID_SIGHT에 맞을 때만 */
export const ENTRANCE: Record<string, number> = { KR: 5_000, JP: 1_500, TW: 200, TH: 300, VN: 250_000, PH: 400, HK: 150, SG: 30, FR: 20, GU: 30 };
const PAID_SIGHT = /박물관|미술관|수족관|아쿠아리움|전망대|테마파크|놀이공원|동물원|식물원|궁$|궁궐|성$|사찰|유적지|월드|랜드|타워|힐스|museum|aquarium|zoo|observ|tower|theme park|palace|castle|musée|louvre|orsay/i;

/** 경로 API가 요금을 안 준 대중교통 1번 1인 대략값(현지 통화). 일본은 늘 이 값(추정 구간) */
export const TRANSIT_RIDE: Record<string, number> = { KR: 1_500, JP: 250, TW: 25, TH: 40, VN: 10_000, PH: 30, HK: 12, SG: 2, FR: 2.5, GU: 4 };

/** 공항·역 ↔ 숙소 왕복 1인 대략값(현지 통화). 렌터카면 0 */
export const TRANSFER: Record<string, number> = { KR: 3_000, JP: 2_400, TW: 300, TH: 300, VN: 300_000, PH: 600, HK: 120, SG: 20, FR: 28, GU: 40 };

/** 렌터카 하루(보험 포함) 대략값(원)과 1km 기름값(원) */
export const RENTAL_DAY_KRW: Record<string, number> = { KR: 60_000, JP: 80_000, TW: 80_000, VN: 70_000, PH: 70_000, TH: 60_000, FR: 90_000, GU: 90_000, SG: 120_000, HK: 120_000 };
const FUEL_KRW_PER_KM = 150;

/** 환율이 아직 없을 때(DB 없음·갱신 실패) 쓰는 대략값(1외화 = ?원, 2026-12-14 값) */
export const FALLBACK_KRW_PER: Record<string, number> = { KRW: 1, JPY: 8.2, TWD: 40, THB: 39, VND: 0.051, PHP: 21, HKD: 170, SGD: 1020, EUR: 1430, USD: 1330 };

// ── 결과 모양 ─────────────────────────────────────────────

export type BudgetKey = 'flight' | 'lodging' | 'intercity' | 'local' | 'food' | 'entrance';

export type BudgetLine = {
  key: BudgetKey;
  label: string;
  /** 1인 원화(10원 단위) */
  perPersonKrw: number;
  /** 외화일 때 1인 현지 통화 금액(원화 병기용) */
  local: Local | null;
  /** 표로 잡은 대략값이면 true(화면 "추정"). KTX·고속버스는 "예상"(estimated false, expected true) */
  estimated: boolean;
  /** 예산과 비교하는 합계에 넣는지(항공 제외 예산이면 항공 false) */
  counted: boolean;
  /** 아예 빠진 이유. 예: "이미 예약함", "항공권 있음" */
  excluded: string | null;
  /** 계산 근거 한 줄 */
  note: string;
};

export type TripBudget = {
  lines: BudgetLine[];
  /** 1인 합계(원, counted만) */
  totalKrw: number;
  /** 1인 예산(원). 정하지 않았으면 null */
  limitKrw: number | null;
  scope: BudgetScope;
  /** 넘은 금액(원). 안 넘었거나 예산이 없으면 0 */
  overKrw: number;
  /** 넘었을 때 줄일 방법(1~3개) */
  tips: string[];
  /** 나눈 사람 수(아이 포함) */
  people: number;
  /** 현지 통화 환율(1외화 = ?원). fallback이면 대략값 */
  rate: { currency: string; krw: number; date: string | null; fallback: boolean } | null;
  checkedAt: string;
  /** 사용자가 넣은 실제 가격(4.4). 반영된 항목만. 다시 계산할 때 그대로 넘깁니다. 예전 일정엔 없음 */
  override?: BudgetOverride;
};

/** 사용자가 넣은 실제 가격(원, 일행 전체 금액). 예산 탭(4.4)에서 씀. 1인 금액은 인원수로 나눔 */
export type BudgetOverride = Partial<Record<BudgetKey, number>>;

/** 실제 가격을 넣을 수 있는 항목(예약 사이트에서 값을 보는 것). 빠진 항목(항공권 있음·이미 예약함)은 제외 */
export const OVERRIDABLE: readonly BudgetKey[] = ['flight', 'lodging', 'intercity'];

/** 넣을 수 있는 가장 큰 금액(원). 잘못 친 자릿수를 막음 */
export const OVERRIDE_MAX_KRW = 100_000_000;

/** 화면·API가 보낸 값을 받을 수 있는 override로 거름(모르는 항목·음수·너무 큰 값은 버림) */
export function readBudgetOverride(v: unknown): BudgetOverride {
  if (!v || typeof v !== 'object') return {};
  const out: BudgetOverride = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (!OVERRIDABLE.includes(k as BudgetKey) || typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > OVERRIDE_MAX_KRW) continue;
    out[k as BudgetKey] = Math.round(n);
  }
  return out;
}

const round10 = (n: number) => Math.round(n / 10) * 10;

function lodgingStyle(style: string | null | undefined) {
  return LODGING_STYLE.find((s) => style && s.match.test(style)) ?? { label: style || '호텔', factor: 1, perPerson: false };
}

/** 구글 가격대 가운데 값. "N 이상"(max 없음)이면 N의 1.2배 */
const rangeMid = (r: NonNullable<PlanItem['place']['priceRange']>) => (r.max != null ? (r.min + r.max) / 2 : r.min * 1.2);

const isPaidSight = (it: PlanItem) => it.place.category === '관광지' && PAID_SIGHT.test(`${it.place.name} ${it.place.nameLocal ?? ''} ${it.place.categoryDetail ?? ''}`);

/** 말로 읽기 좋은 대략 금액. 10만 원 넘으면 만 원 단위("약 36만 원"), 그 아래는 천 원 단위 */
export function roughWon(n: number): string {
  if (n >= 100_000) return `약 ${Math.round(n / 10_000).toLocaleString('ko-KR')}만 원`;
  if (n >= 1_000) return `약 ${(Math.round(n / 1_000) * 1_000).toLocaleString('ko-KR')}원`;
  return formatWon(n);
}

/**
 * 대화 답장에 붙일 예산 설명(마크다운). 첫 줄에 1인·일행 합계와 예산 비교, 항목 표(금액·계산 근거),
 * 남는 돈(쇼핑 등은 빠짐) 또는 넘은 금액과 줄일 방법, 마지막에 추정이라는 말과 예산 탭 안내.
 */
export function budgetSummary(b: TripBudget): string {
  const left = b.limitKrw ? b.limitKrw - b.totalKrw : 0;
  const people = b.people > 1 ? `, ${b.people}명이면 ${roughWon(b.totalKrw * b.people)}` : '';
  // 예산 근처면 대략 금액끼리 같아 보이므로 정확한 금액으로
  const vs = b.limitKrw
    ? b.overKrw
      ? ` 1인 예산 ${formatWon(b.limitKrw)}보다 **${formatWon(b.overKrw)} 많아요**.`
      : left < 30_000
        ? ` 1인 예산 ${formatWon(b.limitKrw)}에 거의 꽉 차요(${formatWon(left)} 남아요).`
        : ` 1인 예산 ${roughWon(b.limitKrw)} 안이에요.`
    : '';
  const head = `**1인 ${roughWon(b.totalKrw)}**${people}이에요.${vs}`;
  const cell = (t: string) => t.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const local = (l: BudgetLine) => (l.local && l.local.currency !== 'KRW' ? ` (${l.local.amount.toLocaleString('ko-KR')} ${l.local.currency})` : '');
  const rows = b.lines.map((l) =>
    l.excluded
      ? `| ${cell(l.label)} | 빠짐 | ${cell(l.excluded)} |`
      : `| ${cell(l.label)} | ${formatWon(l.perPersonKrw)}${local(l)}${l.counted ? '' : ' (예산 밖)'} | ${cell(l.note || '-')} |`,
  );
  const table = ['| 항목 | 1인 | 어떻게 셈했나 |', '| --- | --- | --- |', ...rows].join('\n');
  const after = b.overKrw
    ? b.tips.length
      ? ['줄이려면', ...b.tips.map((t) => `- ${t}`)].join('\n')
      : null
    : left >= 10_000
      ? `남는 ${roughWon(left)}은 쇼핑·기념품·간식에 쓸 수 있어요. 쇼핑 비용은 위 금액에 들어 있지 않아요.`
      : b.limitKrw
        ? '쇼핑·기념품 비용은 위 금액에 들어 있지 않아서 예산이 빠듯해요.'
        : '쇼핑·기념품 비용은 위 금액에 들어 있지 않아요.';
  // 실제 가격을 넣을 수 있는 항목만(해외면 KTX 없음)
  const real = b.lines.filter((l) => OVERRIDABLE.includes(l.key) && !l.excluded).map((l) => l.label);
  return [
    ['### 예산', head].join('\n'),
    table,
    after,
    `금액은 일정과 표로 잡은 추정이에요.${real.length ? ` ${real.join('·')} 실제 가격을 결과의 예산 탭에 넣으면 다시 계산해요.` : ''}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * 일정·조건으로 1인 예산을 추정합니다.
 * rates: 통화별 1외화 = ?원(서버가 exchange.ts로 채움). 없는 통화는 FALLBACK_KRW_PER.
 */
export function estimateBudget(
  c: TripConditions,
  days: PlanDay[],
  lodging: TripSkeleton['lodging'],
  opts: { rates?: Record<string, { krw: number; date: string | null }>; override?: BudgetOverride } = {},
): TripBudget | null {
  if (!c.destination) return null;
  const city = cityInfo(c.destination.city);
  const country = city?.country ?? (c.destination.isDomestic ? 'KR' : '');
  const currency = city?.currency ?? 'KRW';
  const krwPer = (cur: string) => (cur === 'KRW' ? 1 : opts.rates?.[cur]?.krw ?? FALLBACK_KRW_PER[cur] ?? 0);
  const people = Math.max(1, c.travelers ?? (c.adults ?? 2) + c.children.length);
  const adults = Math.max(1, c.adults ?? people - c.children.length);
  const nights = Math.max(0, c.nights ?? days.length - 1);
  const items = days.flatMap((d) => d.items);
  const scope: BudgetScope = c.budget?.scope ?? 'unknown';
  const toLocalLine = (amountLocal: number) => (currency === 'KRW' ? null : { currency, amount: Math.round(amountLocal * 100) / 100 });
  const lines: BudgetLine[] = [];

  // 항공
  if (needsFlight(c)) {
    const base = FLIGHT_KRW[c.destination.city] ?? (c.destination.isDomestic ? FLIGHT_DOMESTIC_DEFAULT : FLIGHT_OVERSEAS_DEFAULT);
    // 아이: 국제선 2~11살 75%, 국내선 50%, 2살 미만 국제선 10%·국내선 0
    const childFactor = (age: number) => (age >= 0 && age < 2 ? (c.destination!.isDomestic ? 0 : 0.1) : age < 12 ? (c.destination!.isDomestic ? 0.5 : 0.75) : 1);
    const total = base * (people - c.children.length) + c.children.reduce((s, a) => s + base * childFactor(a), 0);
    const have = c.flight === 'have';
    lines.push({
      key: 'flight', label: '항공', perPersonKrw: have ? 0 : round10(total / people), local: null, estimated: true, counted: !have && scope !== 'excl_flight' && scope !== 'excl_flight_lodging',
      excluded: have ? '항공권 있음' : null,
      note: `왕복 이코노미 대략 ${formatWon(base)}(어른 1명)${c.children.length ? ', 아이는 국제선 75%·국내선 50%로 넣고 인원수로 나눔' : ''}`,
    });
  }

  // 숙소
  if (nights > 0) {
    const st = lodgingStyle(c.lodging?.style);
    const room = HOTEL_ROOM_CITY_KRW[c.destination.city] ?? HOTEL_ROOM_KRW[country] ?? 150_000;
    const rooms = Math.ceil(adults / 2);
    const perNight = st.perPerson ? room * st.factor * people : room * st.factor * rooms;
    const booked = Boolean(c.lodging?.booked);
    lines.push({
      key: 'lodging', label: '숙소', perPersonKrw: booked ? 0 : round10((perNight * nights) / people), local: null, estimated: true,
      counted: !booked && scope !== 'excl_flight_lodging', excluded: booked ? '이미 예약함' : null,
      note: `${st.label} ${nights}박${st.perPerson ? ' 1인 침대' : ` 방 ${rooms}개`} 1박 대략 ${formatWon(round10(st.perPerson ? room * st.factor : room * st.factor))}${lodging?.area ? ` · ${lodging.area}` : ''}`,
    });
  }

  // 도시 간(국내 KTX·고속버스, 서울 출발 표)
  if (c.destination.isDomestic && (c.intercityMode === 'ktx' || c.intercityMode === 'express_bus')) {
    const est = intercityEstimate('서울', c.destination.city);
    const leg = c.intercityMode === 'ktx' ? est.ktx : est.bus;
    if (leg) {
      const tight = (c.budget?.perPerson ?? Infinity) < 200_000;
      const fare = c.intercityMode === 'express_bus' && tight && leg.fareRange ? leg.fareRange.min : leg.fare;
      lines.push({
        key: 'intercity', label: c.intercityMode === 'ktx' ? 'KTX' : '고속버스', perPersonKrw: fare * 2, local: null, estimated: false, counted: true, excluded: null,
        note: `${leg.from} ↔ ${leg.to} 왕복 ${formatWon(fare)} × 2(예상)${c.intercityMode === 'express_bus' && leg.fareRange && tight ? ` · 일반 고속 기준, 우등이면 ${formatWon(leg.fare * 2)}` : ''}`,
      });
    } else {
      lines.push({ key: 'intercity', label: c.intercityMode === 'ktx' ? 'KTX' : '고속버스', perPersonKrw: 0, local: null, estimated: false, counted: false, excluded: '표에 없는 구간', note: '예매 사이트에서 확인' });
    }
  }

  // 현지 교통: 구간 요금 + 택시 나눠 내기 + 렌터카 + 공항·역 이동
  const rental = c.localTransport === 'rental_car';
  const vehicles = Math.ceil(people / TAXI_SEATS);
  let localKrw = 0;
  let taxiKrw = 0;
  let driveM = 0;
  const parts: string[] = [];
  for (const it of items) {
    const l = it.legToNext;
    if (!l || l.mode === 'walk') continue;
    if (l.mode === 'drive') {
      driveM += l.distanceM;
      if (rental) {
        if (l.fare) localKrw += (l.fare.amount * krwPer(l.fare.currency)) / people; // 통행료
        continue;
      }
      if (l.fare) {
        const krw = (l.fare.amount * krwPer(l.fare.currency) * vehicles) / people;
        taxiKrw += krw;
        localKrw += krw;
      }
      continue;
    }
    localKrw += l.fare ? l.fare.amount * krwPer(l.fare.currency) : (TRANSIT_RIDE[country] ?? 0) * krwPer(currency);
  }
  if (taxiKrw) parts.push(`택시 ${formatWon(round10(taxiKrw))}(차 ${vehicles}대 나눠 냄, 추정)`);
  if (rental) {
    const carDays = Math.max(1, days.filter((d) => d.kind !== 'travel').length);
    const day = RENTAL_DAY_KRW[country] ?? 80_000;
    const car = (day * carDays + (driveM / 1000) * FUEL_KRW_PER_KM) / people;
    localKrw += car;
    parts.push(`렌터카 ${carDays}일 대략 ${formatWon(day)}/일 + 기름값`);
  } else {
    const transfer = (TRANSFER[country] ?? 0) * krwPer(currency);
    localKrw += transfer;
    if (transfer) parts.push(`${c.destination.isDomestic && !needsFlight(c) ? '역·터미널' : '공항'} ↔ 숙소 왕복`);
  }
  lines.push({
    key: 'local', label: '현지 교통', perPersonKrw: round10(localKrw), local: toLocalLine(localKrw / (krwPer(currency) || 1)), estimated: true, counted: true, excluded: null,
    note: ['일정 속 대중교통 요금', ...parts].join(' · '),
  });

  // 식비: 구글 가격대(priceRange)가 있으면 그 가운데 값, 없으면 표값 × 가격대 배수
  const meal = MEAL[country] ?? MEAL.KR;
  let foodKrw = 0;
  let meals = 0;
  let cafes = 0;
  let priced = 0;
  for (const it of items) {
    if (it.place.category !== '식당' && it.place.category !== '카페') continue;
    if (it.place.category === '식당') meals++;
    else cafes++;
    const r = it.place.priceRange;
    if (r && krwPer(r.currency)) {
      foodKrw += rangeMid(r) * krwPer(r.currency);
      priced++;
      continue;
    }
    const f = it.place.priceLevel != null ? PRICE_LEVEL_FACTOR[Math.max(0, Math.min(4, it.place.priceLevel))] : 1;
    foodKrw += (it.place.category === '식당' ? meal.meal : meal.cafe) * f * krwPer(meal.currency);
  }
  foodKrw += meal.meal * BREAKFAST_FACTOR * nights * krwPer(meal.currency);
  const foodLocal = foodKrw / (krwPer(meal.currency) || 1);
  lines.push({
    key: 'food', label: '식비', perPersonKrw: round10(foodKrw), local: toLocalLine(foodLocal), estimated: true, counted: true, excluded: null,
    note: `일정 속 식당 ${meals}번·카페 ${cafes}번${nights ? ` + 아침 ${nights}번` : ''}${priced ? `, ${priced}곳은 구글 지도 가격대` : ''}${priced < meals + cafes || nights ? `, ${priced ? '나머지는 ' : ''}1번 대략 ${meal.currency === 'KRW' ? formatWon(meal.meal) : `${meal.meal.toLocaleString('ko-KR')} ${meal.currency}`}` : ''}`,
  });

  // 입장료: 국내는 TourAPI 입장료(무료면 0)를 먼저, 없으면 이름·분류로 유료일 것 같은 곳만 표값
  let entranceKrw = 0;
  const paid: string[] = [];
  let known = 0;
  let guessed = 0;
  for (const it of items) {
    const fee = it.place.entranceFee;
    if (fee) {
      known++;
      if (fee.amount > 0) paid.push(`${it.place.name} ${formatWon(fee.amount)}`);
      entranceKrw += fee.amount * krwPer(fee.currency);
    } else if (isPaidSight(it)) {
      guessed++;
      paid.push(it.place.name);
      entranceKrw += (ENTRANCE[country] ?? 0) * krwPer(currency);
    }
  }
  lines.push({
    key: 'entrance', label: '입장료', perPersonKrw: round10(entranceKrw), local: toLocalLine(entranceKrw / (krwPer(currency) || 1)),
    estimated: guessed > 0 || !known, counted: true, excluded: null,
    note: [paid.length ? `${paid.slice(0, 4).join(', ')}${paid.length > 4 ? ` 외 ${paid.length - 4}곳` : ''}` : '입장료가 드는 곳 없음', known ? `${known}곳은 관광공사 입장료(어른)` : null, guessed ? `${guessed}곳은 대략 ${ENTRANCE[country]?.toLocaleString('ko-KR')} ${currency}` : null]
      .filter(Boolean)
      .join(' · '),
  });

  // 사용자가 넣은 실제 가격(4.4, 일행 전체 금액 → 1인). 빠진 항목(항공권 있음·이미 예약함)엔 넣지 않음
  const override: BudgetOverride = {};
  for (const [k, v] of Object.entries(readBudgetOverride(opts.override))) {
    const line = lines.find((l) => l.key === k && !l.excluded);
    if (!line) continue;
    override[line.key] = v;
    Object.assign(line, { perPersonKrw: round10(v / people), estimated: false, local: null, note: people > 1 ? `직접 넣은 가격 · ${people}명 합계 ${formatWon(v)}` : '직접 넣은 가격' });
  }

  const totalKrw = lines.filter((l) => l.counted).reduce((s, l) => s + l.perPersonKrw, 0);
  const limitKrw = c.budget?.perPerson && !c.budget.none ? c.budget.perPerson : null;
  const overKrw = limitKrw ? Math.max(0, totalKrw - limitKrw) : 0;
  const rate = currency === 'KRW' ? null : { currency, krw: krwPer(currency), date: opts.rates?.[currency]?.date ?? null, fallback: !opts.rates?.[currency] };
  return { lines, totalKrw, limitKrw, scope, overKrw, tips: overKrw ? budgetTips(c, lines, overKrw, { taxiKrw: round10(taxiKrw), nights, people, rooms: Math.ceil(adults / 2), fixed: Object.keys(override) as BudgetKey[] }) : [], people, rate, checkedAt: BUDGET_CHECKED_AT, ...(Object.keys(override).length ? { override } : {}) };
}

/**
 * 예산을 넘었을 때 줄일 방법. 아낄 수 있는 금액이 큰 순으로 1~3개(늘 하나 이상).
 * fixed: 실제 가격을 넣은 항목(이미 정한 값이라 줄일 방법에서 뺌)
 */
export function budgetTips(c: TripConditions, lines: BudgetLine[], overKrw: number, x: { taxiKrw: number; nights: number; people: number; rooms: number; fixed?: BudgetKey[] }): string[] {
  const line = (k: BudgetKey) => (x.fixed?.includes(k) ? undefined : lines.find((l) => l.key === k && l.counted));
  const tips: Array<{ save: number; text: string }> = [];
  const lodging = line('lodging');
  if (lodging && lodging.perPersonKrw > 0) {
    const st = lodgingStyle(c.lodging?.style);
    if (!st.perPerson) {
      const cheaper = st.factor > 0.75 ? LODGING_STYLE[1] : LODGING_STYLE[0];
      // 1인 숙박비는 방 값 × 배수 × 방 수 ÷ 인원(도미토리는 침대 값) → 배수 비율로 바로 계산
      const ratio = cheaper.perPerson ? (cheaper.factor * x.people) / (st.factor * x.rooms) : cheaper.factor / st.factor;
      const save = round10(lodging.perPersonKrw * (1 - ratio));
      if (save > 0) tips.push({ save, text: `숙소를 ${cheaper.label}로 바꾸면 1인 약 ${formatWon(save)} 줄어요.` });
    }
    if (c.destination?.isDomestic && x.nights === 1) tips.push({ save: lodging.perPersonKrw, text: `숙소 없이 당일치기로 줄이면 1인 약 ${formatWon(lodging.perPersonKrw)} 줄어요.` });
  }
  const food = line('food');
  if (food && food.perPersonKrw > 0) {
    const save = round10(food.perPersonKrw * 0.3);
    tips.push({ save, text: `식사 몇 번을 시장·노점·푸드코트로 바꾸면 1인 약 ${formatWon(save)} 줄어요.` });
  }
  if (x.taxiKrw > 0) {
    const save = round10(x.taxiKrw * 0.7);
    tips.push({ save, text: `택시 구간 일부를 대중교통으로 바꾸면 1인 약 ${formatWon(save)} 줄어요.` });
  }
  const entrance = line('entrance');
  if (entrance && entrance.perPersonKrw > 0) tips.push({ save: entrance.perPersonKrw, text: `입장료가 드는 곳을 무료 명소로 바꾸면 1인 약 ${formatWon(entrance.perPersonKrw)}까지 줄어요.` });
  tips.sort((a, b) => b.save - a.save);
  const out = tips.slice(0, 3).map((t) => t.text);
  if (line('flight')) out.push('항공은 평일 출발이나 일찍 예약하면 더 싸질 수 있어요.');
  if (!out.length) out.push(`예산을 1인 ${formatWon(round10(overKrw))} 정도 늘리거나 일정을 하루 줄여 보세요.`);
  return out.slice(0, 3);
}

/** 하루 1인 예산이 이 값 이하면 빠듯한 여행(범위별). 이동은 택시보다 대중교통을 고름(3.7 검수 11번) */
const THRIFTY_PER_DAY: Record<'all' | 'excl_flight' | 'excl_flight_lodging', number> = { all: 200_000, excl_flight: 130_000, excl_flight_lodging: 80_000 };
export function thriftyTrip(c: Pick<TripConditions, 'budget' | 'nights'>): boolean {
  const b = c.budget;
  if (!b?.perPerson || b.none || b.scope === 'unknown') return false;
  return b.perPerson / ((c.nights ?? 0) + 1) <= THRIFTY_PER_DAY[b.scope];
}
