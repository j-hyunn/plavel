/**
 * 여행 조건 (WBS 3.2). 대화에서 모은 조건을 한 모양으로 들고 다닙니다.
 * AI는 자유 문장에서 값을 뽑기만 하고(extract.ts), 합치기·날짜 보정·기본값은 여기 코드가 정합니다.
 * 브라우저에서도 씁니다(조건 요약 바 글자). 서버 전용 코드를 넣지 마세요.
 */
import { cityInfo } from '@/lib/places/cities';
import { intercityEstimate } from '@/lib/places/intercity';

export type TimeOfDay = 'dawn' | 'morning' | 'afternoon' | 'evening' | 'night';

/** 가는 편·오는 편 하나(항공·KTX·버스). 시각은 "HH:MM" */
export type TravelLeg = {
  date: string | null;
  departTime: string | null;
  arriveTime: string | null;
  /** 출발 공항·역 이름. 예: 김포, 서울역 */
  from: string | null;
  to: string | null;
  /** 시각 없이 "저녁쯤"처럼만 말했을 때 */
  timeOfDay: TimeOfDay | null;
};

export type IntercityModeChoice = 'flight' | 'ktx' | 'express_bus' | 'car';
export type Companion = 'solo' | 'couple' | 'friends' | 'family' | 'parents';
export type Walking = 'low' | 'normal' | 'high';
export type LocalTransport = 'transit' | 'rental_car' | 'taxi';
/** 예산에 무엇이 들어가나. all: 항공·숙소 포함, excl_flight: 항공 제외, excl_flight_lodging: 항공·숙소 제외 */
export type BudgetScope = 'all' | 'excl_flight' | 'excl_flight_lodging' | 'unknown';

export type TripConditions = {
  destination: { city: string; country: string; isDomestic: boolean } | null;
  /** 여행 첫날·마지막 날(YYYY-MM-DD). 밤 비행기로 떠나면 첫날은 한국에서 떠나는 날 */
  startDate: string | null;
  endDate: string | null;
  nights: number | null;
  outbound: TravelLeg | null;
  inbound: TravelLeg | null;
  /** 여행지까지 가는 수단 */
  intercityMode: IntercityModeChoice | null;
  /** 출발 공항·역(국내 기차·버스는 서울 쪽 역). 예: 인천, 김포, 서울역 */
  origin: string | null;
  /** 항공권: 이미 있음 / 아직(후보가 필요함). 비행기를 안 타면 null */
  flight: 'have' | 'need' | null;
  travelers: number | null;
  /** 어른 수(부모님 포함) */
  adults: number | null;
  /** 60대 이상 어른 수 */
  seniors: number | null;
  /** 아이 나이. 나이를 모르면 -1 */
  children: number[];
  companion: Companion | null;
  /** 1인 예산(원). none은 "정하지 않음"을 사용자가 고른 것 */
  budget: { perPerson: number | null; scope: BudgetScope; none: boolean } | null;
  interests: string[];
  /** 꼭 가고 싶은 곳·지역. 예: 루브르, 교토(하루) */
  mustVisit: string[];
  walking: Walking | null;
  /** 숙소: booked면 이미 잡음(area가 숙소 위치), 아니면 원하는 지역·스타일 */
  lodging: { booked: boolean | null; area: string | null; style: string | null } | null;
  /** 여행지 안에서 다니는 방법 */
  localTransport: LocalTransport | null;
  /** 낮잠 13~15시, 첫 해외여행처럼 일정에 반영할 말 */
  notes: string[];
};

/** 사용자가 말하지 않아 기본값으로 채운 항목(조건 요약 바에 "기본"으로 보임) */
export type DefaultField = 'travelers' | 'budget' | 'walking' | 'intercity' | 'origin' | 'flight' | 'interests' | 'lodging';

export function emptyConditions(): TripConditions {
  return {
    destination: null,
    startDate: null,
    endDate: null,
    nights: null,
    outbound: null,
    inbound: null,
    intercityMode: null,
    origin: null,
    flight: null,
    travelers: null,
    adults: null,
    seniors: null,
    children: [],
    companion: null,
    budget: null,
    interests: [],
    mustVisit: [],
    walking: null,
    lodging: null,
    localTransport: null,
    notes: [],
  };
}

// ── 날짜 ────────────────────────────────────────────────

/** 한국 시간 오늘(YYYY-MM-DD) */
export function todayKst(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export function weekdayKo(date: string): string {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** 이번 주(offset 0)·다음 주(1) 토요일. 오늘이 일요일이면 "이번 주말"은 지난 주말이 아니라 다음 토요일 */
export function weekendSaturday(today: string, offset = 0): string {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const toSat = dow === 0 ? 6 : 6 - dow;
  return addDays(today, toSat + offset * 7);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 지난 날짜면 내년으로(사용자는 앞으로 갈 여행을 말함). 날짜 꼴이 아니면 null */
function futureDate(date: string | null, today: string): string | null {
  if (!date || !DATE_RE.test(date) || Number.isNaN(Date.parse(date))) return null;
  if (date >= today) return date;
  // AI가 올해로 적은 1월 22일 → 내년 1월 22일. 연도를 아예 잘못 적었으면 오늘 기준으로 다시 붙임
  const year = date.slice(5) >= today.slice(5) ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) + 1;
  return `${year}${date.slice(4)}`;
}

function cleanLeg(leg: TravelLeg | null, today: string): TravelLeg | null {
  if (!leg) return null;
  return {
    ...leg,
    date: futureDate(leg.date, today),
    departTime: leg.departTime && TIME_RE.test(leg.departTime) ? leg.departTime : null,
    arriveTime: leg.arriveTime && TIME_RE.test(leg.arriveTime) ? leg.arriveTime : null,
  };
}

// ── 합치기와 보정 ─────────────────────────────────────────

const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

function mergeObj<T extends object>(base: T | null, patch: Partial<{ [K in keyof T]: T[K] | null }> | null): T | null {
  if (!patch) return base;
  const out = { ...(base ?? {}) } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) if (v !== null && v !== undefined) out[k] = v;
  return Object.keys(out).length ? (out as T) : base;
}

/** AI가 새 말에서 뽑은 값(patch)을 지금 조건에 덮습니다. null은 "말 안 함"이라 그대로 둡니다. 목록은 더합니다. */
export function mergeConditions(base: TripConditions, patch: Partial<TripConditions>): TripConditions {
  const out: TripConditions = { ...base };
  const scalarKeys = [
    'startDate', 'endDate', 'nights', 'intercityMode', 'origin', 'flight', 'travelers', 'adults', 'seniors', 'companion', 'walking', 'localTransport',
  ] as const;
  for (const k of scalarKeys) {
    const v = patch[k];
    if (v !== null && v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  if (patch.destination?.city) {
    out.destination = base.destination?.city === patch.destination.city ? { ...base.destination, ...patch.destination } : patch.destination;
  }
  out.outbound = mergeObj(base.outbound, patch.outbound ?? null);
  out.inbound = mergeObj(base.inbound, patch.inbound ?? null);
  out.lodging = mergeObj(base.lodging, patch.lodging ?? null);
  if (patch.budget) {
    const b = patch.budget;
    out.budget = {
      perPerson: b.perPerson ?? (b.none ? null : base.budget?.perPerson ?? null),
      scope: b.scope && b.scope !== 'unknown' ? b.scope : base.budget?.scope ?? 'unknown',
      none: b.perPerson ? false : b.none || (base.budget?.none ?? false),
    };
    if (!out.budget.perPerson && !out.budget.none) out.budget = base.budget;
  }
  if (patch.children?.length) out.children = patch.children;
  out.interests = uniq([...base.interests, ...(patch.interests ?? [])]);
  out.mustVisit = uniq([...base.mustVisit, ...(patch.mustVisit ?? [])]);
  out.notes = uniq([...base.notes, ...(patch.notes ?? [])]);
  return out;
}

/** 섬처럼 비행기로 가는 국내 여행지 */
const FLY_DOMESTIC = new Set(['제주', '울릉']);

/** 비행기를 타는 여행인가(해외, 제주, 또는 사용자가 비행기라고 함) */
export function needsFlight(c: TripConditions): boolean {
  if (!c.destination) return false;
  if (c.intercityMode === 'flight') return true;
  if (c.intercityMode) return false;
  return !c.destination.isDomestic || FLY_DOMESTIC.has(c.destination.city);
}

/**
 * 합친 뒤 코드로 맞추는 것들: 도시 표의 국가·국내 여부, 지난 날짜는 내년, 박수 ↔ 끝 날짜, 인원 합, 동행으로 아는 인원.
 * AI가 틀리기 쉬운 계산을 여기서 다시 합니다.
 */
export function normalizeConditions(input: TripConditions, today: string): TripConditions {
  const c: TripConditions = { ...input, children: [...input.children] };

  if (c.destination) {
    const info = cityInfo(c.destination.city);
    if (info) c.destination = { city: info.city, country: info.country, isDomestic: info.isDomestic };
  }

  c.outbound = cleanLeg(c.outbound, today);
  c.inbound = cleanLeg(c.inbound, today);
  c.startDate = futureDate(c.startDate, today) ?? c.outbound?.date ?? null;
  c.endDate = futureDate(c.endDate, today);
  if (c.startDate && c.endDate && c.endDate < c.startDate) {
    // 12/30~1/2처럼 해를 넘기는 여행
    const next = `${Number(c.endDate.slice(0, 4)) + 1}${c.endDate.slice(4)}`;
    c.endDate = daysBetween(c.startDate, next) <= 60 ? next : null;
  }
  if (c.nights !== null && (c.nights < 0 || c.nights > 60)) c.nights = null;
  if (c.startDate && c.endDate) {
    // 3박 5일(밤 비행기)처럼 박수가 날수-1보다 작을 수 있어서, 말한 박수가 맞지 않을 때만 날짜로 고침
    const span = daysBetween(c.startDate, c.endDate);
    if (c.nights === null || c.nights > span || c.nights < span - 1) c.nights = span;
  }
  else if (c.startDate && c.nights !== null) c.endDate = addDays(c.startDate, c.nights);
  if (!c.inbound?.date && c.endDate && c.inbound) c.inbound = { ...c.inbound, date: c.endDate };

  // 인원: 동행으로 알 수 있는 것
  if (c.companion === 'solo') {
    c.travelers = 1;
    c.adults = 1;
  }
  if (c.companion === 'couple' && c.travelers === null && !c.children.length) c.travelers = 2;
  if (c.companion === 'family' && c.adults === null && c.children.length && c.travelers === null) c.adults = 2;
  if (c.travelers === null && c.adults !== null) c.travelers = c.adults + c.children.length;
  if (c.adults === null && c.travelers !== null) c.adults = Math.max(1, c.travelers - c.children.length);
  if (c.seniors !== null && c.adults !== null && c.seniors > c.adults) c.seniors = c.adults;

  // 비행기를 안 타는 여행엔 항공권 칸이 없음
  if (!needsFlight(c) && c.intercityMode !== null) c.flight = null;
  // 항공 편 시각을 말했으면 항공권이 있는 것
  if (needsFlight(c) && c.flight === null && (c.outbound?.arriveTime || c.outbound?.departTime) && (c.inbound?.departTime || c.inbound?.arriveTime)) {
    c.flight = 'have';
  }
  return c;
}

/** 아이(7살 이하)나 부모님이 같이 가면 덜 걷는 일정이 기본 */
/** 매일 비워 둘 시간(분, 0시 기준). 예: 낮잠 13:00~15:00 → { start: 780, end: 900 } */
export type RestWindow = { start: number; end: number; label: string };

const REST_WORDS = /낮잠|휴식|쉬는\s*시간|쉬어야/;
const REST_TIME = /(오전|오후)?\s*(\d{1,2})(?:[:시]\s*(\d{1,2})?\s*분?)?\s*(?:~|-|–|부터|에서)\s*(오전|오후)?\s*(\d{1,2})(?:[:시]\s*(\d{1,2})?\s*분?)?/;

/**
 * 메모에서 매일 비워 둘 시간을 읽습니다(3.7 검수 3번: 낮잠을 프롬프트에만 맡겨 제주 2·4일차 점심이 낮잠 시간에 들어감).
 * AI가 메모를 "아이 낮잠 13:00~15:00"처럼 적지만 "1시부터 3시까지"도 읽습니다. 낮잠·휴식은 낮이라 7시 전 숫자는 오후로 봅니다.
 */
export function restWindows(notes: string[]): RestWindow[] {
  const out: RestWindow[] = [];
  for (const n of notes) {
    if (!REST_WORDS.test(n)) continue;
    const m = REST_TIME.exec(n);
    if (!m) continue;
    const hour = (ampm: string | undefined, h: number, fallback?: string) => {
      const ap = ampm ?? fallback;
      if (ap === '오후' && h < 12) return h + 12;
      if (ap === '오전') return h === 12 ? 0 : h;
      return h < 7 ? h + 12 : h;
    };
    const start = hour(m[1], Number(m[2])) * 60 + Number(m[3] ?? 0);
    const end = hour(m[4], Number(m[5]), m[1]) * 60 + Number(m[6] ?? 0);
    if (end > start && end - start <= 6 * 60) out.push({ start, end, label: REST_WORDS.exec(n)![0].replace(/\s+/g, ' ') });
  }
  return out;
}

export function easyPace(c: TripConditions): boolean {
  return (c.seniors ?? 0) > 0 || c.companion === 'parents' || c.children.some((age) => age < 0 || age <= 7);
}

/** 국내 기차·버스 여행에서 고를 수 있는 수단(표 기준, 서울 출발) */
export function domesticModes(city: string): Array<'ktx' | 'express_bus'> {
  const { ktx, bus } = intercityEstimate('서울', city);
  return [...(ktx ? (['ktx'] as const) : []), ...(bus ? (['express_bus'] as const) : [])];
}

/**
 * 더 물을 게 없을 때 빈 칸을 기본값으로 채웁니다. 무엇을 기본값으로 채웠는지 함께 돌려줘 조건 요약 바에 "기본"으로 보입니다.
 */
export function applyDefaults(input: TripConditions): { conditions: TripConditions; defaults: DefaultField[] } {
  const c: TripConditions = { ...input };
  const defaults: DefaultField[] = [];
  if (c.travelers === null) {
    c.travelers = 2;
    c.adults = 2;
    defaults.push('travelers');
  }
  if (!c.budget || (!c.budget.perPerson && !c.budget.none)) {
    c.budget = { perPerson: null, scope: 'unknown', none: true };
    defaults.push('budget');
  }
  if (c.budget.scope === 'unknown' && c.budget.perPerson) {
    // 말하지 않았으면: 항공권이 있으면 항공 제외, 아직이면 항공 포함
    c.budget = { ...c.budget, scope: c.flight === 'have' ? 'excl_flight' : 'all' };
  }
  if (c.walking === null) {
    c.walking = easyPace(c) ? 'low' : 'normal';
    defaults.push('walking');
  }
  if (needsFlight(c)) {
    if (c.flight === null) {
      c.flight = 'need';
      defaults.push('flight');
    }
    if (c.flight === 'need' && !c.origin) {
      c.origin = c.destination?.isDomestic ? '김포' : '인천';
      defaults.push('origin');
    }
    c.intercityMode = 'flight';
  } else if (c.destination?.isDomestic && !c.intercityMode) {
    const modes = domesticModes(c.destination.city);
    c.intercityMode = modes[0] ?? 'car';
    defaults.push('intercity');
  }
  if (c.destination?.isDomestic && !needsFlight(c) && !c.origin && c.intercityMode !== 'car') {
    c.origin = '서울';
  }
  if (!c.interests.length && !c.mustVisit.length) {
    c.interests = ['대표 명소', '맛집'];
    defaults.push('interests');
  }
  if (!c.lodging?.booked && !c.lodging?.area && !c.lodging?.style) {
    c.lodging = { booked: false, area: null, style: (c.budget.perPerson ?? Infinity) < 200_000 ? '게스트하우스' : '호텔' };
    defaults.push('lodging');
  }
  if (!c.localTransport) c.localTransport = c.destination && !c.destination.isDomestic && c.destination.country === 'VN' ? 'taxi' : 'transit';
  return { conditions: c, defaults };
}

// ── 화면 글자 ─────────────────────────────────────────────

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function formatWon(n: number): string {
  return `${n.toLocaleString('ko-KR')}원`;
}

const SCOPE_TEXT: Record<BudgetScope, string> = { all: '', excl_flight: ' (항공 제외)', excl_flight_lodging: ' (항공·숙소 제외)', unknown: '' };
const MODE_TEXT: Record<IntercityModeChoice, string> = { flight: '비행기', ktx: 'KTX', express_bus: '고속버스', car: '자가용' };

/** 조건 요약 바(ConditionBar)에 넣을 글자. 모르는 칸은 undefined, 기본값은 "(기본)" */
export function conditionLabels(c: TripConditions, defaults: DefaultField[] = []) {
  const tag = (f: DefaultField, s: string) => (defaults.includes(f) ? `${s} (기본)` : s);
  let dates: string | undefined;
  // 좁은 화면용 짧은 날짜(요일 없이, 같은 달이면 끝 날짜만): "12/20–23 · 3박 4일"
  let datesShort: string | undefined;
  if (c.startDate && c.endDate) {
    const days = daysBetween(c.startDate, c.endDate) + 1;
    const length = days === 1 ? '당일' : `${c.nights ?? days - 1}박 ${days}일`;
    dates = `${md(c.startDate)}(${weekdayKo(c.startDate)})–${md(c.endDate)}(${weekdayKo(c.endDate)}) · ${length}`;
    const sameMonth = c.startDate.slice(0, 7) === c.endDate.slice(0, 7);
    datesShort = `${md(c.startDate)}${days === 1 ? '' : `–${sameMonth ? Number(c.endDate.slice(8, 10)) : md(c.endDate)}`} · ${length}`;
  }
  else if (c.startDate) dates = `${md(c.startDate)}(${weekdayKo(c.startDate)})부터`;
  else if (c.nights !== null) dates = c.nights === 0 ? '당일치기' : `${c.nights}박 ${c.nights + 1}일`;

  let people: string | undefined;
  if (c.travelers !== null) {
    const kids = c.children.length ? ` (아이 ${c.children.length})` : '';
    people = tag('travelers', c.travelers === 1 ? '혼자' : `${c.travelers}명${kids}`);
  }

  let budget: string | undefined;
  if (c.budget?.perPerson) budget = `1인 ${formatWon(c.budget.perPerson)}${SCOPE_TEXT[c.budget.scope]}`;
  else if (c.budget?.none) budget = defaults.includes('budget') ? '예산 보통 (기본)' : '예산 정하지 않음';

  let move: string | undefined;
  const fly = needsFlight(c);
  if (fly && c.flight) move = tag('flight', c.flight === 'have' ? '항공권 있음' : `항공권 아직${c.origin ? ` · ${c.origin}` : ''}`);
  else if (!fly && c.intercityMode) move = tag('intercity', MODE_TEXT[c.intercityMode]);
  return { destination: c.destination?.city, dates, datesShort: datesShort ?? dates, people, budget, move, moveIsFlight: fly };
}

/** 조건이 다 모였을 때 AI 답에 쓰는 한 줄 요약 */
export function summarize(c: TripConditions, defaults: DefaultField[] = []): string {
  const l = conditionLabels(c, defaults);
  const parts = [l.destination, l.dates, l.people, l.budget, l.move].filter(Boolean).map((s) => s!.replace(' (기본)', ''));
  const extra: string[] = [];
  if (c.mustVisit.length) extra.push(`꼭 갈 곳 ${c.mustVisit.join('·')}`);
  if (c.interests.length && !defaults.includes('interests')) extra.push(`${c.interests.join('·')} 위주`);
  return [...parts, ...extra].join(', ');
}
