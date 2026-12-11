/**
 * 고정 시나리오 11개(docs/test-scenarios.md)의 첫 입력, 칩 답, 기대 결과.
 * - conditions.test.ts: `ideal`(AI가 제대로 뽑았을 때 값)로 질문 규칙을 네트워크 없이 확인
 * - scripts/check-conditions.ts: 실제 AI로 첫 입력을 돌려 `ideal`·`expect`와 비교
 * 날짜가 "이번 주말"·"모레"인 D5·O4는 TODAY 기준입니다.
 */
import { emptyConditions, type BudgetScope, type TravelLeg, type TripConditions } from './conditions';
import type { ChipAnswers, QuestionId } from './questions';
import { runTurn, type Extractor } from './turn';

/** 테스트 기준일(수요일). 실제 AI 확인 스크립트는 오늘 날짜를 씁니다. */
export const SCENARIO_TODAY = '2026-12-09';

export type Scenario = {
  id: string;
  message: string;
  /** 첫 입력에서 AI가 뽑아야 하는 값(빈 칸은 null) */
  ideal: Partial<TripConditions>;
  /** 질문 수 상한(문서의 "N번 안") */
  maxQuestions: number;
  /** 물어볼 수 있는 질문과 그때 고를 칩. 여기에 없는 질문이 나오면 "필요 없는 칩"으로 실패 */
  answers: Partial<Record<QuestionId, ChipAnswers>>;
  /** 끝났을 때 확인할 값(일부) */
  expect: {
    city: string;
    startDate: string;
    endDate: string;
    travelers: number;
    children?: number[];
    budgetPerPerson?: number | null;
    budgetScope?: BudgetScope;
    flight?: 'have' | 'need' | null;
    origin?: string;
    intercityMode?: TripConditions['intercityMode'];
    localTransport?: TripConditions['localTransport'];
    walking?: TripConditions['walking'];
    lodgingBooked?: boolean;
  };
};

const leg = (l: Partial<TravelLeg>): TravelLeg => ({ date: null, departTime: null, arriveTime: null, from: null, to: null, timeOfDay: null, ...l });
const ideal = (p: Partial<TripConditions>): Partial<TripConditions> => ({ ...emptyConditions(), ...p });

export const SCENARIOS: Scenario[] = [
  {
    id: 'D1',
    message:
      '1월 22일 금요일 퇴근하고 저녁 7시쯤 서울역에서 KTX 타고 부산 가서 일요일 저녁에 올라올 거야. 친구 3명이고 1인 40만 원 정도. 맛집이랑 카페 위주로, 숙소는 서면이나 해운대 쪽이면 좋겠어.',
    ideal: ideal({
      destination: { city: '부산', country: 'KR', isDomestic: true },
      startDate: '2027-01-22',
      endDate: '2027-01-24',
      nights: 2,
      outbound: leg({ date: '2027-01-22', departTime: '19:00', from: '서울역', to: '부산역' }),
      inbound: leg({ date: '2027-01-24', timeOfDay: 'evening', from: '부산역', to: '서울역' }),
      intercityMode: 'ktx',
      origin: '서울역',
      travelers: 3,
      companion: 'friends',
      budget: { perPerson: 400_000, scope: 'unknown', none: false },
      interests: ['맛집', '카페'],
      lodging: { booked: false, area: '서면 또는 해운대', style: null },
      notes: ['퇴근 후 출발'],
    }),
    maxQuestions: 0,
    answers: {},
    expect: { city: '부산', startDate: '2027-01-22', endDate: '2027-01-24', travelers: 3, budgetPerPerson: 400_000, intercityMode: 'ktx', origin: '서울역' },
  },
  {
    id: 'D2',
    message:
      '2월 15일부터 18일까지 제주 가요. 남편이랑 5살 아들이랑 셋이고 비행기는 김포에서 9시 10분 출발, 제주 10시 20분 도착이에요. 돌아오는 건 18일 오후 5시 30분 제주 출발이에요. 렌터카 빌릴 거고 아이가 1시부터 3시까지 낮잠 자요.',
    ideal: ideal({
      destination: { city: '제주', country: 'KR', isDomestic: true },
      startDate: '2027-02-15',
      endDate: '2027-02-18',
      nights: 3,
      outbound: leg({ date: '2027-02-15', departTime: '09:10', arriveTime: '10:20', from: '김포', to: '제주' }),
      inbound: leg({ date: '2027-02-18', departTime: '17:30', from: '제주', to: '김포' }),
      intercityMode: 'flight',
      origin: '김포',
      flight: 'have',
      travelers: 3,
      adults: 2,
      children: [5],
      companion: 'family',
      localTransport: 'rental_car',
      notes: ['아이 낮잠 13:00~15:00'],
    }),
    maxQuestions: 2,
    answers: {
      budget: { budget: ['500000'] },
      style: { interests: ['아이와 놀거리', '자연·풍경'], lodgingStyle: ['리조트·가족형'] },
    },
    expect: {
      city: '제주', startDate: '2027-02-15', endDate: '2027-02-18', travelers: 3, children: [5], budgetPerPerson: 500_000, budgetScope: 'excl_flight',
      flight: 'have', localTransport: 'rental_car', walking: 'low',
    },
  },
  {
    id: 'D3',
    message: '3월 1일 월요일 아침에 부모님 모시고 경주 1박2일 다녀오려고 해. 나까지 3명이고 부모님이 60대라 많이 안 걸었으면 좋겠어. 역사 유적 위주로, 1인 30만 원.',
    ideal: ideal({
      destination: { city: '경주', country: 'KR', isDomestic: true },
      startDate: '2027-03-01',
      endDate: '2027-03-02',
      nights: 1,
      outbound: leg({ date: '2027-03-01', timeOfDay: 'morning' }),
      travelers: 3,
      adults: 3,
      seniors: 2,
      companion: 'parents',
      budget: { perPerson: 300_000, scope: 'unknown', none: false },
      interests: ['역사 유적'],
      walking: 'low',
    }),
    maxQuestions: 2,
    answers: {
      intercity: { intercity: ['ktx'] },
      style: { lodgingStyle: ['한옥'] },
    },
    expect: { city: '경주', startDate: '2027-03-01', endDate: '2027-03-02', travelers: 3, budgetPerPerson: 300_000, intercityMode: 'ktx', origin: '서울', walking: 'low' },
  },
  {
    id: 'D4',
    message: '혼자 속초 1박2일 갈래. 2월 8일 월요일 출발, 화요일 돌아와. 돈이 별로 없어서 교통비 숙박비 다 해서 15만 원 안으로. 바다 보고 시장 구경하고 싶어. 차 없어.',
    ideal: ideal({
      destination: { city: '속초', country: 'KR', isDomestic: true },
      startDate: '2027-02-08',
      endDate: '2027-02-09',
      nights: 1,
      travelers: 1,
      adults: 1,
      companion: 'solo',
      budget: { perPerson: 150_000, scope: 'all', none: false },
      interests: ['바다', '시장'],
      localTransport: 'transit',
    }),
    maxQuestions: 1,
    answers: { style: { lodgingStyle: ['게스트하우스·호스텔'], walking: ['normal'] } },
    expect: { city: '속초', startDate: '2027-02-08', endDate: '2027-02-09', travelers: 1, budgetPerPerson: 150_000, budgetScope: 'all', intercityMode: 'express_bus', localTransport: 'transit' },
  },
  {
    id: 'D5',
    message: '이번 주말에 전주 가고 싶어',
    ideal: ideal({ destination: { city: '전주', country: 'KR', isDomestic: true }, startDate: '2026-12-12' }),
    maxQuestions: 5,
    answers: {
      duration: { duration: ['1'] },
      party: { partySize: ['2'], companion: ['couple'] },
      style: { interests: ['역사·문화', '맛집'], lodgingStyle: ['한옥'], walking: ['normal'] },
      budget: { budget: ['none'] },
      intercity: { intercity: ['ktx'] },
    },
    expect: { city: '전주', startDate: '2026-12-12', endDate: '2026-12-13', travelers: 2, budgetPerPerson: null, origin: '서울', intercityMode: 'ktx' },
  },
  {
    id: 'O1',
    message: '2월 19일 금요일 저녁부터 2박3일, 3명, 1인 70만 원, 맛집이랑 쇼핑 위주',
    ideal: ideal({
      destination: null,
      startDate: '2027-02-19',
      endDate: '2027-02-21',
      nights: 2,
      outbound: leg({ date: '2027-02-19', timeOfDay: 'evening' }),
      travelers: 3,
      budget: { perPerson: 700_000, scope: 'unknown', none: false },
      interests: ['맛집', '쇼핑'],
    }),
    // PRD 문장에 도시가 없어 목적지를 먼저 물음(필수). 시나리오 문서의 도쿄는 이 답으로 채움
    maxQuestions: 3,
    answers: {
      destination: { city: ['도쿄'] },
      flight: { flight: ['need'], origin: ['김포'] },
      style: { lodgingStyle: ['가성비 호텔'], walking: ['normal'] },
    },
    expect: { city: '도쿄', startDate: '2027-02-19', endDate: '2027-02-21', travelers: 3, budgetPerPerson: 700_000, budgetScope: 'all', flight: 'need', origin: '김포' },
  },
  {
    id: 'O2',
    message: '3월 4일 목요일 간사이공항 11시 30분 도착, 7일 일요일 저녁 8시 10분 간사이 출발이에요. 숙소는 난바에 잡았어요. 둘이서 가고 항공·숙소 빼고 1인 100만 원. 하루는 교토 가고 싶어요.',
    ideal: ideal({
      destination: { city: '오사카', country: 'JP', isDomestic: false },
      startDate: '2027-03-04',
      endDate: '2027-03-07',
      nights: 3,
      outbound: leg({ date: '2027-03-04', arriveTime: '11:30', to: '간사이' }),
      inbound: leg({ date: '2027-03-07', departTime: '20:10', from: '간사이' }),
      intercityMode: 'flight',
      flight: 'have',
      travelers: 2,
      budget: { perPerson: 1_000_000, scope: 'excl_flight_lodging', none: false },
      mustVisit: ['교토'],
      lodging: { booked: true, area: '난바', style: null },
    }),
    maxQuestions: 0,
    answers: {},
    expect: { city: '오사카', startDate: '2027-03-04', endDate: '2027-03-07', travelers: 2, budgetPerPerson: 1_000_000, budgetScope: 'excl_flight_lodging', flight: 'have', lodgingBooked: true },
  },
  {
    id: 'O3',
    message: '오키나와 가족여행 3박4일 생각 중이에요. 1월 30일 출발이고 렌터카 빌릴 거예요. 아이가 7살, 3살 둘이에요.',
    ideal: ideal({
      destination: { city: '오키나와', country: 'JP', isDomestic: false },
      startDate: '2027-01-30',
      endDate: '2027-02-02',
      nights: 3,
      children: [7, 3],
      companion: 'family',
      localTransport: 'rental_car',
    }),
    maxQuestions: 3,
    answers: {
      flight: { flight: ['need'], origin: ['인천'] },
      budget: { budget: ['1000000'] },
      style: { interests: ['아이와 놀거리', '바다·해변'], lodgingStyle: ['리조트·가족형'] },
    },
    expect: {
      city: '오키나와', startDate: '2027-01-30', endDate: '2027-02-02', travelers: 4, children: [7, 3], budgetPerPerson: 1_000_000, budgetScope: 'all',
      flight: 'need', origin: '인천', localTransport: 'rental_car', walking: 'low',
    },
  },
  {
    id: 'O4',
    message: '첫 해외여행인데 혼자 타이베이 가보려고요. 모레 출발해서 3박4일, 비행기 포함 60만 원으로 가능할까요? 야시장이랑 지우펀 가고 싶어요.',
    ideal: ideal({
      destination: { city: '타이베이', country: 'TW', isDomestic: false },
      startDate: '2026-12-11',
      endDate: '2026-12-14',
      nights: 3,
      flight: 'need',
      travelers: 1,
      adults: 1,
      companion: 'solo',
      budget: { perPerson: 600_000, scope: 'all', none: false },
      interests: ['야시장'],
      mustVisit: ['지우펀'],
      notes: ['첫 해외여행'],
    }),
    maxQuestions: 2,
    answers: {
      flight: { origin: ['인천'] },
      style: { lodgingStyle: ['게스트하우스·호스텔'], walking: ['normal'] },
    },
    expect: { city: '타이베이', startDate: '2026-12-11', endDate: '2026-12-14', travelers: 1, budgetPerPerson: 600_000, budgetScope: 'all', flight: 'need', origin: '인천' },
  },
  {
    id: 'O5',
    message: '3월 15일 월요일 저녁 6시 40분에 샤를드골 도착, 21일 일요일 밤 9시 출발이에요. 둘이서 가고 항공 빼고 1인 250만 원. 루브르랑 오르세는 꼭 가고 싶고 숙소는 아직이에요.',
    ideal: ideal({
      destination: { city: '파리', country: 'FR', isDomestic: false },
      startDate: '2027-03-15',
      endDate: '2027-03-21',
      nights: 6,
      outbound: leg({ date: '2027-03-15', arriveTime: '18:40', to: '샤를드골' }),
      inbound: leg({ date: '2027-03-21', departTime: '21:00', from: '샤를드골' }),
      intercityMode: 'flight',
      flight: 'have',
      travelers: 2,
      budget: { perPerson: 2_500_000, scope: 'excl_flight', none: false },
      mustVisit: ['루브르', '오르세'],
      lodging: { booked: false, area: null, style: null },
    }),
    maxQuestions: 2,
    answers: { style: { lodgingStyle: ['호텔'], walking: ['normal'] } },
    expect: { city: '파리', startDate: '2027-03-15', endDate: '2027-03-21', travelers: 2, budgetPerPerson: 2_500_000, budgetScope: 'excl_flight', flight: 'have', walking: 'normal' },
  },
  {
    id: 'O6',
    message: '2월 24일 수요일 밤 비행기로 친구랑 둘이 다낭 3박5일 가려고. 비행기 포함 1인 80만 원. 바나힐이랑 호이안은 꼭 가고 싶고 나머지는 해변이랑 맛집.',
    ideal: ideal({
      destination: { city: '다낭', country: 'VN', isDomestic: false },
      startDate: '2027-02-24',
      endDate: '2027-02-28',
      nights: 3,
      outbound: leg({ date: '2027-02-24', timeOfDay: 'night' }),
      intercityMode: 'flight',
      flight: 'need',
      travelers: 2,
      companion: 'friends',
      budget: { perPerson: 800_000, scope: 'all', none: false },
      interests: ['해변', '맛집'],
      mustVisit: ['바나힐', '호이안'],
    }),
    maxQuestions: 2,
    answers: {
      flight: { flight: ['need'], origin: ['인천'] },
      style: { lodgingStyle: ['호텔'], walking: ['normal'] },
    },
    expect: { city: '다낭', startDate: '2027-02-24', endDate: '2027-02-28', travelers: 2, budgetPerPerson: 800_000, budgetScope: 'all', flight: 'need', origin: '인천', localTransport: 'taxi' },
  },
];

/** 첫 입력 → 질문마다 시나리오의 칩 답 → 끝. 물은 질문 목록과 마지막 결과를 돌려줍니다. 시나리오에 없는 질문이 나오면 거기서 멈춤 */
export async function playScenario(s: Scenario, extract: Extractor, today: string) {
  let result = await runTurn({ message: s.message, today }, extract);
  const asked: QuestionId[] = [];
  while (result.question) {
    asked.push(result.question.id);
    const answers = s.answers[result.question.id];
    if (!answers || asked.length > 6) return { asked, result, unexpected: result.question.id as QuestionId | null };
    result = await runTurn({ conditions: result.state.conditions, asked: result.state.asked, answers, today }, async () => ({}));
  }
  return { asked, result, unexpected: null as QuestionId | null };
}
