import 'server-only';
import { cityInfo } from '@/lib/places/cities';
import { distanceM, WALK_COMPUTE_UNDER_M, walkingLeg } from '@/lib/places/geo';
import { googleRoute } from '@/lib/places/google';
import { kakaoCarRoute } from '@/lib/places/kakao';
import { routeBetween } from '@/lib/places/route';
import { taxiFare, withTaxiFare } from '@/lib/places/taxi';
import { isTourApiConfigured, lookupDomesticHours } from '@/lib/places/tour-api';
import type { RouteLeg, Weekday } from '@/lib/places/types';
import { tripBooking } from '@/lib/booking/links';
import { isSupabaseConfigured } from '@/lib/env';
import { latestRate } from '@/lib/exchange';
import { getTripWeather, inForecastRange, type DailyWeather } from '@/lib/weather';
import type { ChatAi } from './ai';
import { thriftyTrip } from './budget';
import { collectCandidates, findAnchors } from './candidates';
import { easyPace, formatWon, restWindows, type TripConditions } from './conditions';
import { aiJson, type AiUsage } from './llm';
import type { CheckResult } from './plan-check';
import {
  legKey,
  mergeRevisedDays,
  minStayMin,
  firstTrip,
  firstTripTip,
  normalizePlan,
  hoursFor,
  placeKey,
  roughLeg,
  schedulePlanDay,
  toMin,
  toPlanLeg,
  toTime,
  youtubeUrl,
  dayAnchors,
  type AnchorLeg,
  type DraftItem,
  type NormalizedDraft,
  type PlanAnchor,
  type PlanReplyParts,
  type HoursCheck,
  type PlanCandidate,
  type PlanDay,
  type PlanDraft,
  type RawCandidate,
  type TripAnchors,
  type TripPlan,
} from './plan';
import { dayFrames, dayLine, gatewayOf, type DayFrame, type TripSkeleton } from './skeleton';
import { placeLimit, travelLimits } from './validate';

/**
 * 일정 생성 (WBS 3.4). 후보 모으기 → AI가 번호로 고르고 순서·시간 정하기 → 코드가 맞추기 → 영업시간 → 이동 구간 → 시간표
 * → 코드 검증과 1회 다시 짜기(3.5, plan-check.ts) → 예산 추정(budget.ts).
 * 모델은 운영 gpt-6.1-terra(결정 14), 개발 Claude(`planAi()`).
 */

const str = { type: 'string' };
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

export const PLAN_SCHEMA = obj({
  days: {
    type: 'array',
    items: obj({
      day: { type: 'integer' },
      point: str,
      items: { type: 'array', items: obj({ id: str, start: str, minutes: { type: 'integer' }, does: str, why: str, tip: str }) },
    }),
  },
  reply: str,
  reasons: { type: 'array', items: str },
  highlights: { type: 'array', items: obj({ id: str, why: str }) },
});

const RULES = `너는 여행 계획 서비스의 "일정 짜기" 단계야. 날짜별 지역 뼈대와 장소 후보 목록을 받아, 날마다 갈 곳과 시간을 JSON으로 돌려줘.
- 장소는 반드시 후보 목록의 번호(p1, p2…)로만 골라. 목록에 없는 장소를 만들거나 번호를 지어내지 마. 같은 장소를 두 번 넣지 마.
- 그날 지역(뼈대)에 있는 후보를 먼저 써. 지역이 "?"인 후보는 이름·분류로 판단하되 하루 동선이 짧게. 순서는 이동이 짧아지게.
- 하루 구성: full(하루 종일)은 5~7곳(점심·저녁 식당 각 1곳, 카페 0~1곳 포함), half(반나절)는 3~4곳, evening(저녁만)은 식당·야식 1~2곳. travel(이동만)인 날은 items를 [].
- 먹는 곳 상한: 식당은 full 하루 3곳·half·evening 2곳까지, 카페(디저트·빵집 포함)는 full 2곳·half·evening 1곳까지. 식당·카페를 3곳 이상 잇달아 두지 말고 사이에 관광지·쇼핑을 넣어. 같은 가게(체인의 다른 지점 포함)는 여행 전체에 한 번만. 다른 가게라도 대표 메뉴가 같은 식당(규카츠·라멘·스시·흑돼지·쌀국수 등)은 여행 전체에 한 번만 넣고 끼니마다 메뉴를 바꿔. 먹거리 거리(야시장·시장 골목)는 식당 여러 곳 대신 그곳 하나로.
- 밤에 가는 곳: 야시장·야경·등불 배·바·술집은 17시 뒤(그날 저녁)에 넣어. 낮에 넣지 마.
- why에 "X 근처"·"X 가까운"을 쓰려면 실제로 X에서 걸어갈 만한 거리일 때만 써. 후보의 지역 표시가 없거나 다른 곳이면 근처라고 하지 마.
- 덜 걷는 일정(아이·부모님 동반, 걷기 low)이면 하루 장소를 한두 곳 줄이고 머무는 시간을 넉넉히.
- 시간: start는 "HH:MM"(현지 시각), 그날 시작~끝 안에서. 점심 11:30~13:30, 저녁 18:00~20:00 사이에 식당. minutes는 머무는 시간(관광지 60~150, 식당 50~80, 카페 30~60). 장소 사이 이동 시간(보통 15~30분)을 비워 둬.
- 쉬는 요일이 적힌 곳은 그 요일에 넣지 마. 영업시간이 적힌 곳은 그 시간 안에.
- ★ 표시(꼭 갈 곳)는 뼈대가 정한 날에 꼭 넣어.
- "넣은 영상" 표시는 사용자가 직접 넣은 영상에 나온 곳이야. 가장 먼저, 되도록 많이 넣어. 뼈대 지역과 달라도 하루 동선이 짧게 묶이는 날에 넣어.
- 유튜브 영상에 여러 번 나온 곳(영상 N개)을 우선하되, 관심사와 예산에 맞게 골라.
- 뼈대 줄에 "시작: 공항·역"이 있으면 그날 첫 장소를 그 공항·역 쪽(같이 준 가까운 후보)에서, "끝: 공항·역으로"가 있으면 마지막 장소를 그쪽으로 가는 길에 둬. 그날은 공항·역 반대쪽 먼 곳을 넣지 마(돌아가는 길이 길어짐).
- 메모(예: 낮잠 13~15시)가 있으면 그 시간은 비워 둬.
- 장소 설명은 세 칸. 모두 한국어 해요체, 지역 이름도 한국어로(motobu → 모토부). "placeholder"·"TBD"·영어 문장은 안 돼.
  - does: 거기서 하는 것 한 줄(25자 안팎, 예: "딸기 모찌와 쑥 아이스크림을 먹어요", "거북선 안을 구경해요"). 후보의 메모에 나온 것만 근거로 써. 메모가 없으면 분류·이름에서 알 수 있는 만큼만 짧게(예: "순두부로 점심을 먹어요"). 메뉴·볼거리를 지어내지 마.
  - why: 이 사람에게 고른 이유 한 줄(35자 안팎). 영상 수·넣은 영상 같은 근거나 이 사람 조건(동행·관심사·예산·걷기)·이날 흐름과 이어서(예: "유튜버 4명이 다녀간 곳이라 디저트로 넣었어요", "아이랑 쉬어 가기 좋은 실내라서요"). 모든 장소에 그곳만의 이유를 써.
  - tip: 후보의 팁에 있는 것만 한 줄로 옮겨 써(예: "점심엔 30분쯤 기다릴 수 있어요"). 팁이 없으면 빈 문자열. 지어내지 마.
- point: 날마다 이날을 이렇게 짠 이유 1~2문장(해요체). 왜 이 지역을 묶었고 왜 이 순서인지, 이 사람 조건과 이어서(예: "첫날이라 숙소에서 가까운 동쪽만 돌아요. 저녁은 시장 먹거리로 가볍게 해요."). travel인 날은 빈 문자열.
- 사용자에게 하는 말은 코스를 나열하지 말고 "왜 이렇게 짰는지"를 말해. 해요체, 다정하게, 느낌표 아껴서. "후보"·"목록"·"데이터" 같은 내부 사정은 쓰지 마(예: "후보에 카페가 없어서" 금지).
  - reply: 일정 전체를 한두 문장으로(어디를 거점으로 어떤 흐름인지).
  - reasons: 이렇게 짠 이유 2~4줄. 한 줄에 하나씩, 이 사람 조건(관심사·동행·예산·숙소·걷기·도착과 출발 시각·메모)이 일정에서 어떤 결정이 됐는지(예: "숙소를 신주쿠로 두고 날마다 동쪽·서쪽을 나눠 이동을 줄였어요", "야경이 관심사라 전망대를 저녁마다 하나씩 넣었어요"). 장소를 시간순으로 늘어놓지 마.
  - highlights: 이번 여행에서 꼭 챙길 곳 2~3곳. id는 고른 장소의 번호, why는 이유 한 줄(20자 안팎).
  - 고칠 날만 짤 때는 아래 수정 규칙의 reply를 따르고 reasons·highlights는 [].`;

const KIND_TEXT: Record<DayFrame['kind'], string> = { full: 'full', half: 'half', evening: 'evening', travel: 'travel(이동만)' };
const DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

function conditionLines(c: TripConditions): string[] {
  const people = [
    `${c.travelers ?? 2}명`,
    c.children.length ? `아이 ${c.children.map((a) => (a < 0 ? '나이 모름' : `${a}살`)).join('·')}` : null,
    c.seniors ? `60대 이상 ${c.seniors}명` : null,
    c.companion,
  ].filter(Boolean);
  return [
    `도시: ${c.destination?.city}(${c.destination?.country})`,
    `인원: ${people.join(', ')}`,
    `걷기: ${c.walking ?? 'normal'}${easyPace(c) ? '(덜 걷는 일정)' : ''}`,
    `관심사: ${c.interests.join(', ') || '없음'}`,
    `현지 이동: ${c.localTransport ?? 'transit'}`,
    `예산: ${c.budget?.perPerson ? `1인 ${formatWon(c.budget.perPerson)}` : '정하지 않음'}`,
    c.notes.length ? `메모: ${c.notes.join(' / ')}` : null,
    placeLimit(c) != null ? `하루 장소: 식당 빼고 최대 ${placeLimit(c)}곳(아이 동반, 머무는 시간을 넉넉히)` : null,
  ].filter((x): x is string => Boolean(x));
}

function hoursNote(p: PlanCandidate): string | null {
  const h = p.place.openingHours;
  if (!h) return null;
  if (h.alwaysOpen) return '24시간';
  const parts: string[] = [];
  if (h.closedDays?.length && h.closedDays.length < 7) parts.push(`${h.closedDays.map((d) => DAY_KO[d]).join('')} 휴무`);
  const p0 = h.periods[0];
  if (p0 && h.periods.every((x) => x.open === p0.open && x.close === p0.close)) parts.push(`${p0.open.slice(0, 2)}:${p0.open.slice(2)}~${p0.close.slice(0, 2)}:${p0.close.slice(2)}`);
  return parts.join(' ') || null;
}

/** 영상 메모(여러 영상에서 모은 것, 예전 후보는 note 하나) */
const youtubeNotes = (y: PlanCandidate['youtube']): string[] => (y?.notes?.length ? y.notes : y?.note ? [y.note] : []);

/** 후보 한 줄. 예: "p3 | 식당 | 해운대 | 해운대암소갈비집 | 영상 4개 | 메모: 갈비 먹고 만족 / 웨이팅 김 | 팁: 오픈런 추천 | 월 휴무 | ★4.5" */
export function candidateLine(p: PlanCandidate): string {
  return [
    p.id,
    p.place.category,
    p.area ?? '?',
    `${p.mustVisit ? '★' : ''}${p.place.name}`,
    p.place.categoryDetail ? p.place.categoryDetail.split('>').pop()!.trim() : null,
    p.youtube ? (p.youtube.userVideo ? '넣은 영상' : `영상 ${p.youtube.mentions}개`) : null,
    youtubeNotes(p.youtube).length ? `메모: ${youtubeNotes(p.youtube).join(' / ')}` : null,
    p.youtube?.tip ? `팁: ${p.youtube.tip}` : null,
    hoursNote(p),
    minStayMin(p.place) != null ? `최소 ${minStayMin(p.place)! / 60}시간` : null,
    p.place.rating != null ? `평점 ${p.place.rating}` : null,
    p.place.priceLevel != null ? `가격 ${'₩'.repeat(Math.max(1, p.place.priceLevel))}` : null,
  ]
    .filter(Boolean)
    .join(' | ');
}

/**
 * 수정할 때 더 주는 것: 사용자 말, 고칠 날의 지금 일정(번호 포함), 손대지 않을 날.
 * mode fix: 사용자 말 대신 코드 검증에서 나온 문제(3.5 다시 짜기). message가 문제 목록
 */
export type PlanRevision = { message: string; current: string[]; fixed: string[]; mode?: 'edit' | 'fix' };

const REVISE_RULES = `
수정 요청이야. 위 규칙에 더해:
- 아래 "고칠 날"만 짜. "고정된 날"은 바꾸지 않으니 그 장소를 다시 넣지 마.
- 요청과 상관없는 칸은 "고칠 날의 지금 일정"의 번호·시각을 그대로 둬. 요청한 부분만 바꿔.
- 빼 달라는 곳은 빼고, 새로 찾아 달라는 곳은 후보 목록에서 골라. 맞는 후보가 없으면 가장 가까운 대안을 고르고 reply에 솔직히 말해.
- 사용자가 영상을 넣으며 반영해 달라고 했으면 "넣은 영상" 표시 후보를 고칠 날에 되도록 많이 넣고, 동선이 맞지 않아 못 넣은 곳이 있으면 reply에 말해.
- 근교로 하루 다녀오는 날(예: 파리에서 베르사유)이면 그날 식당·카페도 그 근교 후보(지역 표시가 같은 곳)에서 골라. 원래 도시의 식당을 그대로 두지 마. 이동 시간은 코드가 계산해 보여 주니 "따로 확인해 주세요"라고 하지 마.
- reply: 무엇을 왜 바꿨는지 2문장 안팎. 새로 넣은 곳은 고른 이유(후보 줄에 있는 지역·영상 수·평점·종류, 요청과 맞는 점)를, 뺀 곳·옮긴 시각은 까닭을 짧게.
  후보 줄에 없는 사실(거리·걸리는 시간·전망·줄 서는 집 등)은 지어내지 마. 예: "둘째 날 저녁을 광안리 횟집으로 바꿨어요. 광안리 쪽이고 영상 3개에 나온 집이라 바다 쪽 저녁 동선에 맞춰 넣었어요."`;

const FIX_RULES = `
코드 검증에서 문제가 나온 날을 다시 짜는 단계야. 위 규칙에 더해:
- 아래 "고칠 날"만 짜. "고정된 날"의 장소는 다시 넣지 마.
- "검증에서 나온 문제"를 모두 풀어.
- point·does·why는 고친 결과만 설명해. 무엇을 빼거나 바꿨는지("~를 빼서", "겹치지 않게 바꿨어요")는 쓰지 마. 사용자는 고치기 전 일정을 본 적이 없어.
  - 영업시간 밖: 그 영업시간 안으로 시각을 옮기거나, 그날 쉬는 곳이면 고칠 날 중 여는 날로 옮기거나 다른 후보로 바꿔.
  - 한 구간 이동이 길거나 하루 이동 합계가 길면: 멀리 떨어진 곳을 빼고 "동선에서 가까운 후보"(직선거리)에서 골라 한 지역 안에서 묶어. 식당·카페도 가까운 곳으로.
  - 도보가 길면(덜 걷는 일정): 붙어 있는 곳끼리 이어지게 순서를 바꾸거나 가까운 후보로.
- ★ 꼭 갈 곳은 빼지 마. 그날 쉬면 고칠 날 중 여는 날로 옮겨.
- 문제와 상관없는 칸은 "고칠 날의 지금 일정"의 번호·시각을 그대로 둬.
- reply는 빈 문자열 "".`;

export function buildPlanPrompt(c: TripConditions, skeleton: TripSkeleton, candidates: PlanCandidate[], revise?: PlanRevision, anchors?: TripAnchors | null) {
  const ends = anchors ? dayAnchors(dayFrames(c), anchors) : null;
  const days = skeleton.days.map((d) => {
    const time = d.kind === 'travel' ? '이동만' : `${d.start}~${d.end}`;
    const a = ends?.get(d.day);
    const gate = [
      a?.start && a.start.kind !== 'lodging' ? `시작: ${a.start.name}(가까운 후보 ${nearAnchor(a.start, candidates)})` : null,
      a?.end && a.end.kind !== 'lodging' ? `끝: ${a.end.name}으로(가까운 후보 ${nearAnchor(a.end, candidates)})` : null,
    ].filter(Boolean);
    return `${dayLine(d)} | ${KIND_TEXT[d.kind]} ${time}${d.mustVisit.length ? ` | ★${d.mustVisit.join(', ')}` : ''}${d.theme ? ` | ${d.theme}` : ''}${gate.length ? ` | ${gate.join(' | ')}` : ''}`;
  });
  const user = [
    '여행 조건',
    ...conditionLines(c),
    '',
    revise ? '고칠 날의 뼈대(날짜·요일·시간은 고정)' : '날짜별 뼈대(날짜·요일·시간은 고정)',
    ...days,
    skeleton.lodging ? `숙소 지역: ${skeleton.lodging.area}` : '',
    '',
    `장소 후보 ${candidates.length}곳 (번호 | 분류 | 지역 | 이름 | 세부 | 유튜브 | 영업 | 평점)`,
    ...candidates.map(candidateLine),
    ...(revise
      ? [
          '',
          '고정된 날(바꾸지 않음)',
          ...(revise.fixed.length ? revise.fixed : ['없음']),
          '',
          '고칠 날의 지금 일정',
          ...revise.current,
          '',
          revise.mode === 'fix' ? `검증에서 나온 문제\n${revise.message}` : `사용자의 수정 요청: ${revise.message}`,
        ]
      : []),
  ].join('\n');
  return { system: !revise ? RULES : revise.mode === 'fix' ? RULES + FIX_RULES : RULES + REVISE_RULES, user };
}

/** 공항·역에서 가까운 후보 6곳(직선거리). 후보 줄엔 좌표가 없어서 AI가 그날 첫·마지막 장소를 공항·역 쪽으로 고를 수 있게 줌(3.7 검수 5번) */
export function nearAnchor(a: PlanAnchor, candidates: PlanCandidate[], n = 6): string {
  return candidates
    .map((x) => ({ x, km: distanceM(a.location, x.place.location) / 1000 }))
    .sort((p, q) => p.km - q.km)
    .slice(0, n)
    .map(({ x, km }) => `${x.id} ${km < 10 ? km.toFixed(1) : Math.round(km)}km`)
    .join(', ');
}

/** 공항 안으로 보는 거리(m). 터미널 카페·식당 */
const AIRPORT_INSIDE_M = 300;

/**
 * 공항 안 가게(꼭 갈 곳 빼고)는 후보에서 뺍니다. 공항 쪽 후보를 프롬프트에 주자 "엔제리너스 제주국제공항점"을 첫 장소로 고름(3.7 검수 5번).
 * 역은 역 앞 식당·시장이 흔히 갈 곳이라 빼지 않습니다.
 */
export function withoutAirportInside(candidates: PlanCandidate[], anchors: TripAnchors | null, kind: 'airport' | 'station' | null): PlanCandidate[] {
  if (kind !== 'airport' || !anchors) return candidates;
  const gates = [anchors.arrive, anchors.depart].filter((a): a is PlanAnchor => Boolean(a));
  return candidates.filter((x) => x.mustVisit || x.youtube?.userVideo || !gates.some((g) => distanceM(g.location, x.place.location) < AIRPORT_INSIDE_M));
}

// ── 이동 구간 ─────────────────────────────────────────────

/** 현지 날짜·시각 → Date. 구글 대중교통 시간표에 씀. 100일 밖이면 같은 요일·시각의 다음 주로 당김 */
export function departureAt(date: string, time: string, timeZone: string, now = new Date()): Date {
  const naive = Date.parse(`${date}T${time}:00Z`);
  // 그 순간 현지 시각과 UTC 차이
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(naive));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  let at = naive - (local - naive);
  const week = 7 * 86_400_000;
  if (at > now.getTime() + 90 * 86_400_000 || at < now.getTime()) {
    const weeks = Math.ceil((now.getTime() - at) / week);
    at += weeks * week;
    if (at < now.getTime()) at += week;
  }
  return new Date(at);
}

type LegCtx = {
  domestic: boolean;
  /** 예산이 빠듯한 여행(thriftyTrip): 해외 대중교통을 택시로 덜 바꿈 */
  thrifty?: boolean;
  country?: string;
  timeZone?: string;
  /** 렌터카·택시 여행: 처음부터 차량 경로 */
  byCar: boolean;
  /** 택시 여행(요금을 붙임). 렌터카면 false */
  taxi: boolean;
  /** 부모님 동반·걷기 약하게: 도보 한 구간이 이 분을 넘으면 택시로(null이면 상관없음) */
  walkMaxMin: number | null;
  date: string;
};

/** 차량 한 구간. 국내 카카오모빌리티(택시 요금 포함), 해외 구글 차량 + 택시면 요금표 추정. 실패하면 대략값 */
async function carLeg(a: PlanCandidate, b: PlanCandidate, ctx: LegCtx, taxi: boolean): Promise<RouteLeg> {
  const from = a.place.location;
  const to = b.place.location;
  try {
    const leg = ctx.domestic ? await kakaoCarRoute(from, to, { taxi }) : await googleRoute(from, to, 'drive');
    const priced = taxi ? withTaxiFare(leg, ctx.country) : leg;
    return { ...priced, steps: priced.steps.map((st) => ({ ...st, line: taxi ? (ctx.domestic ? '택시' : '택시·그랩') : st.line })), apiCalls: 1 };
  } catch (e) {
    console.warn('[plan] 차량 경로 실패, 추정값으로', String(e));
    const rough = roughLeg(from, to, true);
    const fare = taxi ? taxiFare(ctx.domestic ? 'KR' : ctx.country, rough.distanceM) : null;
    return { ...rough, fare: fare ? { ...fare, estimated: true } : null, apiCalls: 1 };
  }
}

/**
 * 두 장소 사이 이동. 렌터카·택시면 차량, 아니면 대중교통(route.ts 규칙). 실패해도 추정값으로.
 * 덜 걷는 일정에서 도보가 기준(15분)을 넘으면 택시로 바꿉니다(3.5, 공통 기준 6).
 */
async function legBetween(a: PlanCandidate, b: PlanCandidate, startMin: number, ctx: LegCtx): Promise<RouteLeg> {
  const from = { location: a.place.location, name: a.place.name };
  const to = { location: b.place.location, name: b.place.name };
  const tooFar = (l: RouteLeg) => ctx.walkMaxMin != null && l.mode === 'walk' && l.durationSec > ctx.walkMaxMin * 60;
  if (distanceM(from.location, to.location) < WALK_COMPUTE_UNDER_M) {
    const walk = walkingLeg(from.location, to.location, 'computed');
    return tooFar(walk) ? carLeg(a, b, ctx, !ctx.byCar || ctx.taxi) : walk;
  }
  if (ctx.byCar) return carLeg(a, b, ctx, ctx.taxi);
  const departure = ctx.timeZone ? departureAt(ctx.date, toTime(startMin), ctx.timeZone) : undefined;
  let leg: RouteLeg;
  try {
    leg = await routeBetween(from, to, { domestic: ctx.domestic, country: ctx.country, departureTime: departure, thrifty: ctx.thrifty });
  } catch (e) {
    console.warn('[plan] 이동 구간 실패, 추정값으로', String(e));
    leg = roughLeg(from.location, to.location, false);
  }
  if (!tooFar(leg)) return leg;
  const taxi = await carLeg(a, b, ctx, true);
  return { ...taxi, apiCalls: (leg.apiCalls ?? 0) + (taxi.apiCalls ?? 0) };
}

/** 같은 두 장소 사이 구간은 한 번만 받음(다시 짜기·코드 수정에서 같은 구간이 또 나옴). 키는 장소 ID라 요청 하나 안에서만 씀 */
export type LegCache = Map<string, RouteLeg>;
export const legCacheKey = (a: PlanCandidate, b: PlanCandidate) => `${placeKey(a.place)}>${placeKey(b.place)}`;

/** 공항·역·숙소를 구간 계산에 넣을 수 있는 후보 모양으로(일정에는 안 들어감) */
export function anchorCandidate(a: PlanAnchor, isDomestic: boolean): PlanCandidate {
  return {
    id: `anchor:${a.kind}`,
    place: { provider: 'kakao', providerPlaceId: `anchor:${a.kind}:${a.name}`, name: a.name, category: '교통', location: a.location, isDomestic },
    source: 'search',
    area: null,
    mustVisit: null,
    youtube: null,
    hoursChecked: true,
  };
}

/**
 * AI가 고른 날들을 마무리합니다: 국내에서 영업시간을 아직 확인 안 한 곳만 TourAPI로 찾고(시간표가 여는 시각에 맞출 수 있게 먼저),
 * AI 순서대로 이어지는 구간을 한꺼번에 받고, 시간표를 맞춰 화면 모양(PlanDay)으로 만듭니다. 생성·수정·다시 짜기가 같이 씀.
 */
export async function finishDays(c: TripConditions, drafted: NormalizedDraft['days'], cache: LegCache = new Map(), anchors?: TripAnchors | null) {
  const city = cityInfo(c.destination!.city);
  const byCar = c.localTransport === 'rental_car' || c.localTransport === 'taxi';

  let tourCalls = 0;
  if (c.destination!.isDomestic && isTourApiConfigured()) {
    // 영업시간을 아직 안 찾아본 곳 + 관광지는 입장료를 아직 안 찾아봤으면(예산, 3.5). 같은 조회 한 번에 둘 다 받음
    const needFee = (x: DraftItem['candidate']) => x.place.category === '관광지' && x.place.entranceFee === undefined;
    const need = new Map<string, DraftItem['candidate']>();
    for (const d of drafted) for (const it of d.items) if ((!it.candidate.place.openingHours && !it.candidate.hoursChecked) || needFee(it.candidate)) need.set(it.candidate.id, it.candidate);
    await Promise.all(
      [...need.values()].slice(0, 30).map(async (cand) => {
        try {
          const fee = needFee(cand);
          const r = await lookupDomesticHours(cand.place, { fee });
          tourCalls += r.calls;
          cand.place = {
            ...cand.place,
            openingHours: cand.place.openingHours ?? r.hours,
            ...(r.fee !== undefined || fee ? { entranceFee: r.fee ?? null } : {}),
          };
          cand.hoursChecked = true;
        } catch (e) {
          console.warn('[plan] 영업시간 조회 실패', cand.place.name, String(e));
        }
      }),
    );
  }

  const legs = new Map<string, RouteLeg>();
  let routeCalls = 0;
  const walkMaxMin = travelLimits(c).walkMin;
  await Promise.all(
    drafted.flatMap((d) =>
      d.items.slice(1).map(async (it, i) => {
        const prev = d.items[i];
        const key = legCacheKey(prev.candidate, it.candidate);
        let leg = cache.get(key);
        if (!leg) {
          const ctx: LegCtx = { domestic: c.destination!.isDomestic, thrifty: thriftyTrip(c), country: city?.country, timeZone: city?.timeZone, byCar, taxi: c.localTransport === 'taxi', walkMaxMin, date: d.frame.date };
          leg = await legBetween(prev.candidate, it.candidate, prev.start + prev.minutes, ctx);
          routeCalls += leg.apiCalls ?? 0;
          cache.set(key, leg);
        }
        legs.set(legKey(prev.candidate, it.candidate), leg);
      }),
    ),
  );

  // 공항·역 ↔ 첫·마지막 장소는 실제 구간(같은 캐시), 숙소는 숙소 지역 가운데라 대략값(3.7 검수 5번)
  const ends = anchors ? dayAnchors(dayFrames(c), anchors) : new Map<number, { start: PlanAnchor | null; end: PlanAnchor | null }>();
  const ctxOf = (date: string): LegCtx => ({ domestic: c.destination!.isDomestic, thrifty: thriftyTrip(c), country: city?.country, timeZone: city?.timeZone, byCar, taxi: c.localTransport === 'taxi', walkMaxMin, date });
  const gatewayLeg = async (a: PlanAnchor, cand: PlanCandidate, date: string, startMin: number, toward: boolean): Promise<RouteLeg> => {
    const pseudo = anchorCandidate(a, c.destination!.isDomestic);
    const [from, to] = toward ? [cand, pseudo] : [pseudo, cand];
    const key = legCacheKey(from, to);
    let leg = cache.get(key);
    if (!leg) {
      leg = await legBetween(from, to, startMin, ctxOf(date));
      routeCalls += leg.apiCalls ?? 0;
      cache.set(key, leg);
    }
    return leg;
  };
  const anchorLeg = async (a: PlanAnchor | null, cand: PlanCandidate | undefined, date: string, startMin: number, toward: boolean): Promise<RouteLeg | null> => {
    if (!a || !cand) return null;
    if (a.kind === 'lodging') return toward ? roughLeg(cand.place.location, a.location, byCar) : roughLeg(a.location, cand.place.location, byCar);
    return gatewayLeg(a, cand, date, startMin, toward);
  };
  const allow = gatewayOf(c).allow;
  const legMin = (l: RouteLeg | null) => (l ? Math.max(1, Math.round(l.durationSec / 60)) : 0);
  // 도착한 날: 공항·역에서 첫 장소까지가 여유 몫보다 길면 첫 일정을 늦춤. 떠나는 날: 마지막 장소에서 공항·역까지가 길면 일찍 끝냄
  const framed = await Promise.all(
    drafted.map(async (d) => {
      const a = ends.get(d.frame.day);
      const first = d.items[0];
      const last = d.items.at(-1);
      let { start, end } = d.frame;
      if (a?.start && a.start.kind !== 'lodging' && first && start) {
        const late = legMin(await anchorLeg(a.start, first.candidate, d.frame.date, toMin(start), false)) - allow.arrive;
        if (late > 0 && (!end || toMin(start) + late < toMin(end))) start = toTime(toMin(start) + late);
      }
      if (a?.end && a.end.kind !== 'lodging' && last && end) {
        const early = legMin(await anchorLeg(a.end, last.candidate, d.frame.date, last.start + last.minutes, true)) - allow.depart;
        if (early > 0 && (!start || toMin(end) - early > toMin(start))) end = toTime(toMin(end) - early);
      }
      return { ...d, frame: { ...d.frame, start, end } };
    }),
  );

  let droppedOvertime = 0;
  const rest = restWindows(c.notes);
  const scheduled = framed.map((d) => {
    const s = schedulePlanDay(d.frame, d.items, legs, { byCar, rest });
    droppedOvertime += s.dropped;
    return { frame: d.frame, items: s.items };
  });

  const carLabel = c.localTransport === 'rental_car' ? '렌터카' : undefined;
  // 시간표에서 빠진 곳이 있으면 첫·마지막 장소가 바뀌므로 구간을 그 뒤에 계산
  const anchorLegs = await Promise.all(
    scheduled.map(async ({ frame, items }) => {
      const a = ends.get(frame.day);
      const first = items[0];
      const last = items.at(-1);
      const pack = (p: PlanAnchor | null, leg: RouteLeg | null): AnchorLeg | null => (p && leg ? { kind: p.kind, name: p.name, leg: toPlanLeg(leg, carLabel) } : null);
      const [from, to] = await Promise.all([
        anchorLeg(a?.start ?? null, first?.candidate, frame.date, first?.start ?? 0, false),
        anchorLeg(a?.end ?? null, last?.candidate, frame.date, last?.end ?? 0, true),
      ]);
      const fromLeg = pack(a?.start ?? null, from);
      // 처음 해외여행이면 도착 공항 구간 아래에 공항 → 시내 안내(3.7 검수 11번)
      if (fromLeg && fromLeg.kind === 'arrive' && !c.destination!.isDomestic && firstTrip(c.notes)) fromLeg.tip = firstTripTip(fromLeg.leg, cityInfo(c.destination!.city)?.country);
      return { from: fromLeg, to: pack(a?.end ?? null, to) };
    }),
  );
  const days: PlanDay[] = scheduled.map(({ frame, items }, di) => ({
    ...frame,
    ...(anchors ? { fromAnchor: anchorLegs[di].from, toAnchor: anchorLegs[di].to } : {}),
    items: items.map((it) => {
      const weekday = new Date(`${frame.date}T00:00:00Z`).getUTCDay() as Weekday;
      return {
        candidateId: it.candidate.id,
        place: it.candidate.place,
        start: toTime(it.start),
        end: toTime(it.end),
        minutes: it.minutes,
        why: it.why,
        ...(it.does ? { does: it.does } : {}),
        ...(it.tip ? { tip: it.tip } : {}),
        youtube: it.candidate.youtube ? { ...it.candidate.youtube, url: youtubeUrl(it.candidate.youtube) } : null,
        mustVisit: it.candidate.mustVisit,
        hours: hoursFor(it.candidate.place, weekday, it.start, it.end),
        hoursChecked: it.candidate.hoursChecked || Boolean(it.candidate.place.openingHours),
        legToNext: it.legToNext ? toPlanLeg(it.legToNext, carLabel) : null,
      };
    }),
  }));
  return { days, droppedOvertime, tourCalls, routeCalls };
}

/** 예산 계산에 쓸 현지 통화 환율. DB가 없거나 실패하면 빈 값(budget.ts가 대략값을 씀) */
export async function budgetRates(c: TripConditions): Promise<Record<string, { krw: number; date: string | null }>> {
  const currency = cityInfo(c.destination?.city)?.currency;
  if (!currency || currency === 'KRW' || !isSupabaseConfigured()) return {};
  try {
    const r = await latestRate(currency);
    return r ? { [currency]: { krw: r.rateKrw, date: r.date } } : {};
  } catch (e) {
    console.warn('[plan] 환율 읽기 실패, 대략값으로', String(e));
    return {};
  }
}

/**
 * 여행 날짜의 날씨(4.3). 여행지 도시 가운데 한 곳 기준, 예보 범위 밖이거나 도시를 모르면 {}.
 * 실패해도 일정은 만들어야 하므로 던지지 않음(getTripWeather가 null로 돌려줌).
 */
export async function planWeather(c: TripConditions, dates: string[], now = new Date()): Promise<Record<string, DailyWeather>> {
  const info = cityInfo(c.destination?.city);
  if (!info || !dates.some((d) => inForecastRange(d, info.isDomestic, now))) return {};
  const byDate = await getTripWeather({ location: info.center, domestic: info.isDomestic, city: info.city, dates, now });
  return Object.fromEntries(Object.entries(byDate).filter((e): e is [string, DailyWeather] => e[1] !== null));
}

// ── 생성 ──────────────────────────────────────────────────
// 생성은 장소 수집 → 일정 작성 → 검수 → 예산 단계로 나뉘고, 단계를 잇는 일은 에이전트(agents.ts의 planTrip)가 합니다.
// 여기에는 단계마다 하는 일만 둡니다(기록·시간 제한은 AgentContext).

/** usage: 처음 짜기 + (검증에 실패했으면) 다시 짜기 */
export type PlanResult = { plan: TripPlan; reply: string; usage: AiUsage[] };

export class PlanInputError extends Error {}

/** 장소 수집 결과: 번호 붙은 후보 + 공항·역·숙소 */
export type PlanPool = {
  candidates: PlanCandidate[];
  anchors: TripAnchors;
  calls: { kakao: number; google: number };
  ms: number;
};

/**
 * 1. 후보 모으기(유튜브 DB·카카오·구글·사용자 영상) → 공항·역·숙소 위치(뼈대 지역 가운데를 쓰므로 후보 뒤에).
 * 공항·역 위치는 일정 작성 프롬프트에 들어감(국내 카카오·해외 구글 1~3번이라 짧음).
 */
export async function gatherPlanCandidates(c: TripConditions, skeleton: TripSkeleton, extra: RawCandidate[] = []): Promise<PlanPool> {
  if (!c.destination) throw new PlanInputError('destination');
  if (!skeleton.days.some((d) => d.kind !== 'travel')) throw new PlanInputError('no_days');
  const t0 = Date.now();
  const pool = await collectCandidates(c, skeleton, extra);
  if (!pool.candidates.length) throw new PlanInputError('no_candidates');
  const { anchors, calls } = await findAnchors(c, skeleton, pool.areaCenters).catch((e) => {
    console.warn('[plan] 공항·역·숙소 찾기 실패, 구간 없이', String(e));
    return { anchors: { arrive: null, depart: null, lodging: null } as TripAnchors, calls: { kakao: 0, google: 0 } };
  });
  const candidates = withoutAirportInside(pool.candidates, anchors, gatewayOf(c).kind);
  if (!candidates.length) throw new PlanInputError('no_candidates');
  return { candidates, anchors, calls: { kakao: pool.calls.kakao + calls.kakao, google: pool.calls.google + calls.google }, ms: Date.now() - t0 };
}

export type PlanDraftDays = {
  draft: NormalizedDraft;
  done: Awaited<ReturnType<typeof finishDays>>;
  cache: LegCache;
  reply: string;
  /** 답장 재료(이렇게 짠 이유·꼭 챙길 곳). 최종 일정이 나온 뒤 composePlanReply로 답장을 만듦 */
  replyParts: PlanReplyParts;
  usage: AiUsage;
  ms: { ai: number; routes: number };
};

/** 2~6. AI가 후보 번호로 고름 → 코드가 맞춤(목록에 없는 번호는 버림) → 영업시간 → 이동 구간 → 시간표 */
export async function draftPlanDays(c: TripConditions, skeleton: TripSkeleton, pool: PlanPool, ai: ChatAi, timeoutMs = 75_000): Promise<PlanDraftDays> {
  const t0 = Date.now();
  const { system, user } = buildPlanPrompt(c, skeleton, pool.candidates, undefined, pool.anchors);
  const { data, usage } = await aiJson<PlanDraft>({ structured: true, name: 'trip_plan', system, user, schema: PLAN_SCHEMA, maxTokens: 8000, timeoutMs }, ai);
  const tAi = Date.now();
  const draft = normalizePlan(data, skeleton, pool.candidates, c);
  const cache: LegCache = new Map();
  const done = await finishDays(c, draft.days, cache, pool.anchors);
  const reply = typeof data?.reply === 'string' && data.reply.trim() ? data.reply.trim() : '확인된 장소로 일정을 짰어요.';
  return { draft, done, cache, reply, replyParts: { summary: reply, reasons: data?.reasons, highlights: data?.highlights }, usage, ms: { ai: tAi - t0, routes: Date.now() - tAi } };
}

/** 단계 결과를 화면 모양(TripPlan)으로 묶음. 다시 짜며 꼭 갈 곳이 다른 날로 옮겨졌을 수 있어 누락을 다시 봄 */
export function assemblePlan(x: {
  c: TripConditions;
  skeleton: TripSkeleton;
  pool: PlanPool;
  drafted: PlanDraftDays;
  checked: CheckResult;
  budget: TripPlan['budget'];
  weather?: TripPlan['weather'];
  totalMs: number;
}): TripPlan {
  const { c, skeleton, pool, drafted, checked } = x;
  const base: TripPlan = {
    days: checked.days,
    lodging: skeleton.lodging,
    missingMustVisit: drafted.draft.missingMustVisit,
    checks: checked.checks,
    budget: x.budget,
    anchors: pool.anchors,
    weather: x.weather ?? {},
    booking: tripBooking(c, skeleton.lodging?.area ?? null),
    stats: {
      candidates: pool.candidates.length,
      youtubeCandidates: pool.candidates.filter((p) => p.youtube).length,
      droppedUnknown: drafted.draft.droppedUnknown,
      droppedDuplicate: drafted.draft.droppedDuplicate,
      droppedOvertime: drafted.done.droppedOvertime + checked.droppedOvertime,
      calls: { ...pool.calls, tourApi: drafted.done.tourCalls + checked.tourCalls, routes: drafted.done.routeCalls + checked.routeCalls },
      ms: { candidates: pool.ms, ai: drafted.ms.ai, routes: drafted.ms.routes, check: checked.ms, total: x.totalMs },
    },
  };
  return mergeRevisedDays(base, [], c.mustVisit);
}
