/**
 * 칩 질문 (WBS 3.2). 무엇을 물을지는 AI가 아니라 이 코드가 정합니다. 규칙은 docs/conditions.md.
 *
 * - 질문은 대화 전체에서 3번까지(목적지·날짜·기간처럼 없으면 계획을 못 만드는 것만 넘어서 물음).
 * - 이미 말한 조건은 다시 묻지 않고, 한 번 물은 질문은 다시 묻지 않습니다(답 대신 글을 써도).
 * - 한 질문에 칩 묶음을 여러 개 넣을 수 있습니다(항공권 + 출발 공항, 관심사 + 숙소 + 걷기).
 * - 3번 안에 못 물은 조건은 기본값(applyDefaults)으로 채우고 조건 요약 바에 "기본"으로 보입니다.
 * 브라우저에서도 씁니다.
 */
import { CITIES } from '@/lib/places/cities';
import {
  addDays, applyDefaults, domesticModes, easyPace, mergeConditions, needsFlight, normalizeConditions, summarize, weekendSaturday,
  type Companion, type DefaultField, type TripConditions,
} from './conditions';

export const MAX_QUESTIONS = 3;

export type QuestionId = 'destination' | 'dates' | 'duration' | 'party' | 'flight' | 'flightTimes' | 'style' | 'budget' | 'intercity';
export type GroupId =
  | 'city' | 'when' | 'duration' | 'partySize' | 'companion' | 'flight' | 'origin' | 'interests' | 'lodgingStyle' | 'walking' | 'budget' | 'intercity';

export type ChipGroup = {
  id: GroupId;
  /** 칩 위에 보이는 물음 */
  label: string;
  multiple?: boolean;
  options: Array<{ value: string; label: string }>;
  /** 다른 묶음에서 이 값을 골랐을 때만 보임(예: 항공권 "아직"일 때만 출발 공항) */
  showIf?: { group: GroupId; value: string };
};

export type Question = {
  id: QuestionId;
  /** AI 말 */
  text: string;
  groups: ChipGroup[];
  /** 칩 말고 글로 답하면 좋은 질문(날짜·편 시각)의 입력창 안내 */
  placeholder?: string;
};

export type ConversationState = {
  conditions: TripConditions;
  /** 지금까지 물은 질문(순서대로) */
  asked: QuestionId[];
  defaults: DefaultField[];
  ready: boolean;
};

/** 칩 답: 묶음 id → 고른 값들 */
export type ChipAnswers = Partial<Record<GroupId, string[]>>;

/** 이 질문들은 없으면 계획을 시작할 수 없어서 3번을 넘어도 묻습니다 */
const ESSENTIAL: QuestionId[] = ['destination', 'dates', 'duration'];

// ── 묶음 정의 ─────────────────────────────────────────────

const POPULAR_CITIES = ['제주', '부산', '강릉', '경주', '도쿄', '오사카', '후쿠오카', '타이베이', '다낭', '방콕'];

const DURATION: ChipGroup = {
  id: 'duration',
  label: '며칠 다녀와요?',
  options: [
    { value: '0', label: '당일치기' },
    { value: '1', label: '1박 2일' },
    { value: '2', label: '2박 3일' },
    { value: '3', label: '3박 4일' },
    { value: '4', label: '4박 5일' },
  ],
};

const PARTY_SIZE: ChipGroup = {
  id: 'partySize',
  label: '몇 명이 가요?',
  options: [
    { value: '1', label: '혼자' },
    { value: '2', label: '2명' },
    { value: '3', label: '3명' },
    { value: '4', label: '4명' },
    { value: '5', label: '5명 이상' },
  ],
};

const COMPANION: ChipGroup = {
  id: 'companion',
  label: '누구와 가요?',
  options: [
    { value: 'friends', label: '친구' },
    { value: 'couple', label: '연인·부부' },
    { value: 'family', label: '아이와 가족' },
    { value: 'parents', label: '부모님과' },
  ],
};

const FLIGHT: ChipGroup = {
  id: 'flight',
  label: '항공권은 이미 있나요?',
  options: [
    { value: 'have', label: '있어요' },
    { value: 'need', label: '아직이에요' },
  ],
};

function originGroup(domestic: boolean): ChipGroup {
  const airports = domestic ? ['김포', '김해', '청주', '대구', '광주'] : ['인천', '김포', '김해', '대구', '청주'];
  return { id: 'origin', label: '어느 공항에서 출발해요?', options: airports.map((a) => ({ value: a, label: a })) };
}

function interestsGroup(c: TripConditions): ChipGroup {
  const kids = c.children.length > 0;
  const sea = c.destination ? ['부산', '제주', '강릉', '속초', '여수', '오키나와', '다낭', '나트랑', '세부', '괌'].includes(c.destination.city) : false;
  const base = ['맛집', '카페', '쇼핑', '자연·풍경', '역사·문화', '박물관·미술관', '야경', '체험·액티비티'];
  const list = [...(kids ? ['아이와 놀거리'] : []), ...(sea ? ['바다·해변'] : []), ...base];
  return { id: 'interests', label: '이번 여행에서 하고 싶은 건요?', multiple: true, options: list.map((v) => ({ value: v, label: v })) };
}

function lodgingGroup(c: TripConditions): ChipGroup {
  const country = c.destination?.country;
  const local = country === 'KR' ? ['한옥'] : country === 'JP' ? ['료칸'] : [];
  const list = ['호텔', '가성비 호텔', '게스트하우스·호스텔', ...(c.children.length ? ['리조트·가족형'] : ['리조트']), ...local];
  return { id: 'lodgingStyle', label: '숙소는 어떤 곳이 좋아요?', options: list.map((v) => ({ value: v, label: v })) };
}

const WALKING: ChipGroup = {
  id: 'walking',
  label: '하루에 얼마나 걸어도 괜찮아요?',
  options: [
    { value: 'low', label: '적게' },
    { value: 'normal', label: '보통' },
    { value: 'high', label: '많이 걸어도 OK' },
  ],
};

function budgetGroup(c: TripConditions): ChipGroup {
  const overseas = c.destination && !c.destination.isDomestic;
  const amounts = overseas ? [50, 70, 100, 150, 200] : [20, 30, 50, 70, 100];
  const scope = needsFlight(c) ? (c.flight === 'have' ? ' 항공 제외' : ' 항공 포함') : '';
  return {
    id: 'budget',
    label: `1인 예산은요?${scope ? ` (${scope.trim()})` : ''}`,
    options: [...amounts.map((m) => ({ value: String(m * 10_000), label: `${m}만 원` })), { value: 'none', label: '정하지 않음' }],
  };
}

const INTERCITY_LABEL = { ktx: 'KTX', express_bus: '고속버스' } as const;

// ── 다음 질문 ─────────────────────────────────────────────

/** 지금 조건에서 아직 물어야 하는 질문들(중요한 순서). 물은 적 있는 질문은 뺍니다. */
export function pendingQuestions(state: ConversationState): Question[] {
  const c = state.conditions;
  const out: Question[] = [];

  if (!c.destination) {
    out.push({
      id: 'destination',
      text: '어디로 떠나고 싶어요?',
      groups: [{ id: 'city', label: '많이 가는 곳', options: POPULAR_CITIES.map((v) => ({ value: v, label: v })) }],
      placeholder: '도시 이름을 적어도 돼요',
    });
  }
  if (!c.startDate) {
    out.push({
      id: 'dates',
      text: '언제 떠나요?',
      groups: [{ id: 'when', label: '가까운 날', options: [{ value: 'this', label: '이번 주말' }, { value: 'next', label: '다음 주말' }] }],
      placeholder: '예: 3월 14일부터 2박 3일',
    });
  }
  if (c.startDate && !c.endDate) out.push({ id: 'duration', text: '며칠 동안 다녀올까요?', groups: [DURATION] });
  else if (!c.startDate && c.nights === null) {
    // 날짜 질문에 같이 묶음
    const dates = out.find((q) => q.id === 'dates');
    if (dates) dates.groups.push(DURATION);
  }

  if (c.travelers === null) {
    out.push({ id: 'party', text: '누구와 함께 가요?', groups: c.companion ? [PARTY_SIZE] : [PARTY_SIZE, COMPANION] });
  }

  if (c.destination && needsFlight(c)) {
    const domestic = c.destination.isDomestic;
    if (c.flight === null) {
      out.push({
        id: 'flight',
        text: '항공권은 이미 있나요?',
        groups: c.origin ? [FLIGHT] : [FLIGHT, { ...originGroup(domestic), showIf: { group: 'flight', value: 'need' } }],
      });
    } else if (c.flight === 'need' && !c.origin) {
      out.push({ id: 'flight', text: '어느 공항에서 출발해요?', groups: [originGroup(domestic)] });
    } else if (c.flight === 'have' && !hasFlightTimes(c)) {
      out.push({
        id: 'flightTimes',
        text: '비행기 도착·출발 시각을 알려 주면 그 시간에 맞춰 짤게요.',
        groups: [],
        placeholder: '예: 가는 편 10시 20분 도착, 오는 편 17시 30분 출발',
      });
    }
  }

  // 여행 스타일: 관심사·숙소가 빠졌을 때만 묻고, 걷기 강도는 그 질문에 얹기만 함
  const style: ChipGroup[] = [];
  if (!c.interests.length && !c.mustVisit.length) style.push(interestsGroup(c));
  if (!c.lodging?.booked && !c.lodging?.area && !c.lodging?.style) style.push(lodgingGroup(c));
  if (style.length && c.walking === null && !easyPace(c)) style.push(WALKING);
  if (style.length) {
    const asksInterest = style.some((g) => g.id === 'interests');
    const asksLodging = style.some((g) => g.id === 'lodgingStyle');
    out.push({
      id: 'style',
      text: asksInterest && asksLodging ? '어떤 여행으로 짤까요?' : asksLodging ? '숙소는 어떤 곳이 좋아요?' : '이번 여행에서 하고 싶은 건요?',
      groups: style,
    });
  }

  if (!c.budget || (!c.budget.perPerson && !c.budget.none)) out.push({ id: 'budget', text: '예산은 어느 정도로 생각해요?', groups: [budgetGroup(c)] });

  if (c.destination?.isDomestic && !needsFlight(c) && !c.intercityMode && c.localTransport !== 'rental_car') {
    const modes = domesticModes(c.destination.city);
    if (modes.length > 1) {
      out.push({
        id: 'intercity',
        text: `${c.destination.city}까지 어떻게 가요?`,
        groups: [{ id: 'intercity', label: '서울에서 출발 기준이에요', options: [...modes.map((m) => ({ value: m, label: INTERCITY_LABEL[m] })), { value: 'car', label: '자가용' }] }],
      });
    }
  }

  return out.filter((q) => !state.asked.includes(q.id));
}

/** 조건 요약 바에서 고칠 수 있는 항목 (ConditionBar의 onEdit 값과 같음) */
export type EditField = 'dates' | 'people' | 'budget' | 'flight';

/**
 * 조건이 다 모인 뒤 요약 바의 항목을 눌렀을 때 다시 묻는 질문. 질문 횟수(3번)에는 세지 않습니다.
 * 답은 보통 칩 답처럼 보내면 되고(applyChipAnswers), 글로 답해도 됩니다.
 * flight는 비행기 여행이면 항공권·출발 공항, 아니면 가는 수단을 묻습니다.
 */
export function editQuestion(field: EditField, c: TripConditions): Question {
  if (field === 'dates') {
    return {
      id: 'dates',
      text: '날짜를 어떻게 바꿀까요?',
      groups: [{ id: 'when', label: '언제 떠나요?', options: [{ value: 'this', label: '이번 주말' }, { value: 'next', label: '다음 주말' }] }, DURATION],
      placeholder: '예: 3월 14일부터 2박 3일',
    };
  }
  if (field === 'people') {
    return { id: 'party', text: '인원을 어떻게 바꿀까요?', groups: [PARTY_SIZE, COMPANION], placeholder: '예: 어른 2명, 5살 아이 1명' };
  }
  if (field === 'budget') {
    return { id: 'budget', text: '예산을 어떻게 바꿀까요?', groups: [budgetGroup(c)], placeholder: '예: 1인 80만 원' };
  }
  if (c.destination && needsFlight(c)) {
    return {
      id: 'flight',
      text: '항공권을 어떻게 바꿀까요?',
      groups: [FLIGHT, { ...originGroup(c.destination.isDomestic), showIf: { group: 'flight', value: 'need' } }],
      placeholder: '예: 김포에서 출발해요',
    };
  }
  const modes = c.destination ? domesticModes(c.destination.city) : [];
  return {
    id: 'intercity',
    text: `${c.destination?.city ?? '여행지'}까지 어떻게 갈까요?`,
    groups: [{ id: 'intercity', label: '서울에서 출발 기준이에요', options: [...modes.map((m) => ({ value: m, label: INTERCITY_LABEL[m] })), { value: 'car', label: '자가용' }] }],
  };
}

function hasFlightTimes(c: TripConditions): boolean {
  return Boolean((c.outbound?.arriveTime || c.outbound?.departTime) && (c.inbound?.departTime || c.inbound?.arriveTime));
}

/** 다음에 물을 질문. 없으면 null(조건이 다 모였거나 3번을 다 씀) */
export function nextQuestion(state: ConversationState): Question | null {
  const pending = pendingQuestions(state);
  if (state.asked.length < MAX_QUESTIONS) return pending[0] ?? null;
  return pending.find((q) => ESSENTIAL.includes(q.id)) ?? null;
}

// ── 칩 답 반영 ────────────────────────────────────────────

/** 칩 답을 조건에 넣습니다. AI 호출 없이 코드로만(칩 값은 정해져 있음). */
export function applyChipAnswers(c: TripConditions, answers: ChipAnswers, today: string): TripConditions {
  const patch: Partial<TripConditions> = {};
  const one = (id: GroupId) => answers[id]?.[0];

  const city = one('city');
  if (city) {
    const info = CITIES.find((x) => x.city === city);
    if (info) patch.destination = { city: info.city, country: info.country, isDomestic: info.isDomestic };
  }
  const when = one('when');
  if (when === 'this' || when === 'next') patch.startDate = weekendSaturday(today, when === 'next' ? 1 : 0);
  const duration = one('duration');
  if (duration !== undefined) {
    patch.nights = Number(duration);
    const start = patch.startDate ?? c.startDate;
    if (start) patch.endDate = addDays(start, Number(duration));
  } else if (patch.startDate && c.nights !== null) {
    // 출발일만 바꾸면(요약 바에서 날짜 고치기) 기간은 그대로 두고 끝 날짜를 옮김
    patch.endDate = addDays(patch.startDate, c.nights);
  }
  const size = one('partySize');
  if (size) {
    patch.travelers = Number(size);
    patch.adults = Math.max(1, Number(size) - c.children.length);
    if (size === '1') patch.companion = 'solo';
  }
  const companion = one('companion') as Companion | undefined;
  if (companion && size !== '1') {
    patch.companion = companion;
    if (companion === 'parents' && c.seniors === null) patch.seniors = Math.max(1, Math.min(2, (patch.travelers ?? c.travelers ?? 3) - 1));
    if (companion === 'family' && !c.children.length) patch.children = [-1];
  }
  const flight = one('flight');
  if (flight === 'have' || flight === 'need') patch.flight = flight;
  const origin = one('origin');
  if (origin && flight !== 'have') patch.origin = origin;
  if (answers.interests?.length) patch.interests = answers.interests;
  const lodging = one('lodgingStyle');
  if (lodging) patch.lodging = { booked: false, area: c.lodging?.area ?? null, style: lodging };
  const walking = one('walking');
  if (walking === 'low' || walking === 'normal' || walking === 'high') patch.walking = walking;
  const budget = one('budget');
  if (budget === 'none') patch.budget = { perPerson: null, scope: 'unknown', none: true };
  else if (budget) patch.budget = { perPerson: Number(budget), scope: needsFlight(c) ? (c.flight === 'have' || patch.flight === 'have' ? 'excl_flight' : 'all') : 'all', none: false };
  const mode = one('intercity');
  if (mode === 'ktx' || mode === 'express_bus' || mode === 'car') {
    patch.intercityMode = mode;
    if (mode !== 'car' && !c.origin) patch.origin = '서울';
    if (mode === 'car' && !c.localTransport) patch.localTransport = 'rental_car';
  }
  // 부분 패치를 합칠 때 빈 목록은 "말 안 함"
  return normalizeConditions(mergeConditions(c, patch), today);
}

// ── 한 차례 진행 ─────────────────────────────────────────

export type TurnResult = {
  state: ConversationState;
  /** AI 말 */
  reply: string;
  question: Question | null;
};

/**
 * 조건이 바뀐 뒤 다음 질문을 정하고 상태를 넘깁니다. 물을 게 없으면 기본값을 채우고 ready.
 * 질문을 내보내면 asked에 바로 넣습니다(답 대신 다른 말을 해도 같은 질문을 다시 하지 않음).
 */
export function advance(conditions: TripConditions, asked: QuestionId[]): TurnResult {
  const state: ConversationState = { conditions, asked, defaults: [], ready: false };
  const q = nextQuestion(state);
  if (q) {
    const asking = { ...state, asked: [...asked, q.id] };
    return { state: asking, reply: q.text, question: q };
  }
  const { conditions: filled, defaults } = applyDefaults(conditions);
  const done: ConversationState = { conditions: filled, asked, defaults, ready: true };
  const defaultNote = defaults.some((d) => ['budget', 'walking', 'lodging', 'interests', 'travelers'].includes(d))
    ? ' 말하지 않은 조건은 무난하게 잡았고, 위 요약 바에서 언제든 고칠 수 있어요.'
    : '';
  return { state: done, reply: `좋아요. ${summarize(filled, defaults)}로 정리했어요.${defaultNote}`, question: null };
}

/** 질문 순서 표시(예: 2/3). 3번을 넘는 필수 질문이면 비워 둠 */
export function questionStep(asked: QuestionId[]): string | undefined {
  return asked.length <= MAX_QUESTIONS ? `${asked.length}/${MAX_QUESTIONS}` : undefined;
}
