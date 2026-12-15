import 'server-only';
import type { ChatAi } from './ai';
import { todayKst, type TripConditions } from './conditions';
import { buildPrompt as buildExtractPrompt, EXTRACT_RULES, EXTRACT_SCHEMA } from './extract';
import { aiJson, type AiUsage } from './llm';
import { hoursText, type PlanDay, type ReviseScope, type TripPlan } from './plan';
import type { EditField } from './questions';
import type { TripSkeleton } from './skeleton';

/**
 * 길잡이(Router, WBS 3.10 하네스 3/4). 일정이 나온 뒤 사용자 말 하나를 AI 1번으로 가릅니다.
 * 예전엔 조건 이해(extract.ts)와 수정 범위 판단(plan-revise.ts의 범위 호출)이 따로 불렀습니다.
 *  - intent: conditions(조건 변경) · edit(일정 수정) · answer(질문·감상, 지금 일정 기준으로 답만)
 *  - conditions: 새 말에 있는 조건 조각(조건 이해와 같은 스키마). 합치기·날짜 보정은 코드
 *  - days·searches: 고칠 날과 검색어(edit). 여러 날 확인·게이지는 코드(orchestrator.ts)
 *  - ask: 조건을 바꾸고 싶다는데 값이 없을 때 다시 물을 항목("날짜 바꿀래" → dates 칩)
 * 일정 전에는 조건 이해 하나뿐이라 지금처럼 extract.ts를 씁니다(원가 그대로).
 * 스키마·프롬프트는 공급자 공통. Claude는 null 허용 칸이 많아 프롬프트 방식(structured: false), OpenAI는 구조화 출력.
 */

const str = { type: 'string' };
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

export const ROUTER_SCHEMA = obj({
  intent: { type: 'string', enum: ['conditions', 'edit', 'answer'] },
  conditions: EXTRACT_SCHEMA,
  days: { type: 'array', items: obj({ day: { type: 'integer' }, areas: { type: 'array', items: str }, theme: str }) },
  searches: { type: 'array', items: str },
  ask: { type: ['string', 'null'], enum: ['dates', 'people', 'budget', 'flight', null] },
  reply: str,
});

const RULES = `너는 여행 계획 서비스의 "길잡이"야. 이미 일정이 나온 여행에서 사용자의 새 말 하나를 보고, 무엇을 할지와 새 조건을 JSON으로 정해.

intent
- conditions: 여행 틀을 바꾸는 말(날짜·기간·인원·예산·숙소·항공·가는 수단·현지 이동 수단). 새 값은 conditions에 적어.
  바꾸고 싶다는데 값이 없으면("날짜 바꿀래", "인원 바꾸고 싶어") ask에 그 항목(dates·people·budget·flight)을 적고 conditions는 비워.
- edit: 일정을 바꾸는 요청(장소 빼기·넣기·바꾸기, 특정 날·시간대 변경, "전부 맛집 위주로" 같은 여러 날 변경).
  꼭 가고 싶은 곳·관심사·걷기 같은 말이 같이 있으면 conditions에도 적어(mustVisit·interests·walking).
- answer: 일정에 대한 질문이나 감상처럼 바꿀 게 없는 말. reply로 아래 지금 일정 기준으로 답해(영업시간은 일정에 적힌 것만, 모르는 사실은 모른다고).

days·searches(edit일 때만, 아니면 [])
- days: 다시 짤 날만, 가능한 적게. "둘째 날 저녁"이면 그날 하나. 이동만 하는 날은 넣지 마.
  날을 정하지 않은 요청(예: "하루는 근교 다녀오고 싶어")이면 쓸 수 있는 시간이 긴 날을 골라(도착일·떠나는 날처럼 짧은 날 말고).
  areas는 그날 돌 지역(동네) 1~3곳(한국어 표기, 영어·로마자 금지). 지역을 바꾸라는 말이 없으면 지금 지역 그대로 적어. theme은 15자 안팎.
- searches: 새 장소를 찾아야 할 때 지도 검색어 0~2개(예: "광안리 횟집", "시부야 라멘"). 지금 일정 안에서 빼거나 순서만 바꾸면 [].

reply: answer면 답, edit이면 "바꿔 볼게요" 정도로 짧게(실제 결과 문장은 다음 단계에서 씀), conditions면 무엇을 바꿨는지 짧게. 해요체, 짧고 다정하게, 느낌표 아껴서.

conditions(새 말에 있는 조건 조각) 규칙은 아래 "조건 이해"와 같아.
${EXTRACT_RULES}`;

type RouterDraft = {
  intent: 'conditions' | 'edit' | 'answer';
  conditions: Partial<TripConditions> | null;
  days: Array<{ day: number; areas: string[]; theme: string }>;
  searches: string[];
  ask: EditField | null;
  reply: string;
};

export type RouteInput = {
  message: string;
  conditions: TripConditions;
  plan: TripPlan;
  skeleton: TripSkeleton | null;
  lastQuestion?: string | null;
  today?: string;
};

export type RouteIntent = RouterDraft['intent'];

export type RouteResult = {
  intent: RouteIntent;
  /** 새 말에 있는 조건 조각(없으면 {}) */
  patch: Partial<TripConditions>;
  /** edit일 때 고칠 날과 검색어(날 번호는 아직 거르지 않음) */
  scope: ReviseScope | null;
  ask: EditField | null;
  reply: string;
  usage: AiUsage;
};

/** 길잡이가 보는 하루 한 줄: 날짜·쓸 수 있는 시간·지역 | 시각 장소(분류, 그날 영업시간) */
export function routerDayLine(d: PlanDay, frame?: { start: string | null; end: string | null }): string {
  const md = `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))}(${d.weekday})`;
  if (d.kind === 'travel') return `${d.day}일차 ${md} 이동만`;
  const weekday = new Date(`${d.date}T00:00:00Z`).getUTCDay();
  const items = d.items
    .map((it) => {
      const hours = hoursText(it.place.openingHours, weekday, 60);
      return `${it.start}~${it.end} ${it.place.name}(${it.place.category}${hours ? `, 영업 ${hours}` : ''}${it.mustVisit ? ', 꼭 갈 곳' : ''})`;
    })
    .join(' → ');
  const time = frame?.start && frame.end ? ` (쓸 수 있는 시간 ${frame.start}~${frame.end})` : '';
  return `${d.day}일차 ${md}${time} ${d.areas.join('·')} | ${items || '비어 있음'}`;
}

export function buildRouterPrompt(input: RouteInput): { system: string; user: string } {
  const today = input.today ?? todayKst();
  // 오늘·달력·지금까지 조건·바로 앞 질문·새 말은 조건 이해와 같은 모양
  const base = buildExtractPrompt({ message: input.message, conditions: input.conditions, lastQuestion: input.lastQuestion, today }).user;
  const frames = new Map((input.skeleton?.days ?? []).map((d) => [d.day, d]));
  const plan = input.plan.days.map((d) => routerDayLine(d, frames.get(d.day)));
  const user = ['지금 일정', ...plan, '', base].join('\n');
  return { system: RULES, user };
}

const EDIT_FIELDS: EditField[] = ['dates', 'people', 'budget', 'flight'];

/** 일정 뒤 사용자 말 하나를 가름(AI 1번) */
export async function routeMessage(input: RouteInput, ai: ChatAi, timeoutMs = 20_000): Promise<RouteResult> {
  const { system, user } = buildRouterPrompt(input);
  const { data, usage } = await aiJson<RouterDraft>({ name: 'trip_router', system, user, schema: ROUTER_SCHEMA, maxTokens: 2500, timeoutMs }, ai);
  const intent: RouteIntent = data.intent === 'conditions' || data.intent === 'edit' ? data.intent : 'answer';
  const days = (Array.isArray(data.days) ? data.days : [])
    .filter((d) => Number.isInteger(Number(d?.day)))
    .map((d) => ({ day: Number(d.day), areas: Array.isArray(d.areas) ? d.areas.filter((a) => typeof a === 'string') : [], theme: typeof d.theme === 'string' ? d.theme : '' }));
  const searches = (Array.isArray(data.searches) ? data.searches : []).filter((s) => typeof s === 'string').slice(0, 2);
  return {
    intent,
    patch: data.conditions && typeof data.conditions === 'object' ? data.conditions : {},
    scope: intent === 'edit' && days.length ? { days, searches } : null,
    ask: EDIT_FIELDS.includes(data.ask as EditField) ? (data.ask as EditField) : null,
    reply: typeof data.reply === 'string' ? data.reply.trim() : '',
    usage,
  };
}
