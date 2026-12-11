import 'server-only';
import { addDays, todayKst, weekdayKo, type TripConditions } from './conditions';

/**
 * 조건 이해 (WBS 3.2): 사용자 말 한 번에서 여행 조건을 뽑습니다. 스키마·프롬프트는 공급자 공통이고,
 * 여기 있는 호출은 운영용 OpenAI Responses API + 구조화 출력. 개발용 Claude는 extract-claude.ts, 고르는 곳은 ai.ts.
 * AI는 "새 말에 있는 값"만 돌려주고, 합치기·날짜 보정·무엇을 물을지는 코드(conditions.ts·questions.ts)가 합니다.
 */

const nullable = (schema: Record<string, unknown>) => ({ ...schema, type: [schema.type as string, 'null'] });
const str = { type: 'string' };
const int = { type: 'integer' };
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const enumOf = (values: string[]) => ({ type: ['string', 'null'], enum: [...values, null] });

const LEG = obj({
  date: nullable(str),
  departTime: nullable(str),
  arriveTime: nullable(str),
  from: nullable(str),
  to: nullable(str),
  timeOfDay: enumOf(['dawn', 'morning', 'afternoon', 'evening', 'night']),
});

/** 구조화 출력 스키마. strict 모드라 모든 칸이 required이고, 모르면 null(목록은 빈 배열) */
export const EXTRACT_SCHEMA = obj({
  destination: nullable(obj({ city: str, country: str, isDomestic: { type: 'boolean' } })),
  startDate: nullable(str),
  endDate: nullable(str),
  nights: nullable(int),
  outbound: nullable(LEG),
  inbound: nullable(LEG),
  intercityMode: enumOf(['flight', 'ktx', 'express_bus', 'car']),
  origin: nullable(str),
  flight: enumOf(['have', 'need']),
  travelers: nullable(int),
  adults: nullable(int),
  seniors: nullable(int),
  children: { type: 'array', items: int },
  companion: enumOf(['solo', 'couple', 'friends', 'family', 'parents']),
  budget: nullable(obj({ perPerson: nullable(int), scope: { type: 'string', enum: ['all', 'excl_flight', 'excl_flight_lodging', 'unknown'] }, none: { type: 'boolean' } })),
  interests: { type: 'array', items: str },
  mustVisit: { type: 'array', items: str },
  walking: enumOf(['low', 'normal', 'high']),
  lodging: nullable(obj({ booked: { type: ['boolean', 'null'] }, area: nullable(str), style: nullable(str) })),
  localTransport: enumOf(['transit', 'rental_car', 'taxi']),
  notes: { type: 'array', items: str },
});

const RULES = `너는 여행 계획 서비스의 "조건 이해" 단계야. 사용자의 새 말에서 여행 조건만 뽑아 JSON으로 돌려줘.
- 새 말에 없는 값은 null(목록은 []). 추측하거나 지어내지 마. 앞에서 정한 조건은 "지금까지 조건"에 있으니 다시 적지 않아도 돼. 사용자가 고치면 새 값을 적어.
- destination.city는 한국어 도시 이름(예: 부산, 도쿄, 오키나와, 다낭). country는 ISO 두 글자(KR, JP…). 한국이면 isDomestic=true.
- 날짜는 YYYY-MM-DD. 오늘과 달력을 보고 "이번 주말", "모레", "1월 22일" 같은 말을 실제 날짜로 바꿔. 지난 날짜가 아니라 앞으로 올 날짜야.
- startDate는 여행 첫날(한국에서 떠나는 날), endDate는 마지막 날(여행지에서 떠나는 날). "N박M일"이면 nights=N이고, 시작일도 있으면 endDate=시작일+(M-1)일(밤 비행기 "3박5일"은 시작일+4일). 기간만 있고 시작일이 없으면 nights만. "주말"만 말하고 기간이 없으면 startDate는 토요일, endDate·nights는 null.
- outbound는 가는 편, inbound는 오는 편(비행기·KTX·버스). 시각은 24시간 HH:MM. "저녁 7시쯤" → 19:00. 시각 없이 "밤 비행기", "저녁부터"면 timeOfDay만. from·to는 공항·역 이름(예: 김포, 제주, 서울역, 간사이).
- intercityMode: 여행지까지 가는 수단을 말했을 때만(비행기·KTX·고속버스·자가용). origin은 출발 공항·역(예: 인천, 김포, 서울역).
- flight: 비행기를 타는 여행에서 항공권을 이미 샀으면 have(편 시각을 알려 줌, "비행기 끊었어"), 아직이면 need. "비행기 포함 60만 원"처럼 항공을 예산에 넣는다면 아직 안 산 것이니 need. 알 수 없으면 null.
- travelers는 전체 인원(나 포함), adults는 어른 수(부모님 포함), seniors는 60대 이상 어른 수, children은 아이 나이 목록(나이 모르면 -1). "친구 3명"이 나 포함인지 애매하면 3. 혼자면 travelers 1.
- companion: 혼자 solo, 연인·부부 둘 couple, 친구 friends, 아이와 가족 family, 부모님 모시고 parents.
- budget.perPerson은 1인 원화 금액(만 원 → 10000 곱하기). 전체 금액만 말하면 인원으로 나눠. scope는 무엇이 포함인지: 항공·숙소 다 포함이면 all, 항공 제외 excl_flight, 항공·숙소 제외 excl_flight_lodging, 말 안 했으면 unknown. 국내 "교통비 숙박비 다 해서"는 all. 예산 없다·안 정했다고 하면 none=true.
- interests는 짧은 한국어 관심사(맛집, 카페, 쇼핑, 바다·해변, 역사·문화, 야시장 등). mustVisit은 꼭 가고 싶다고 이름을 댄 곳·지역(루브르, 교토, 바나힐 등).
- walking: 많이 안 걷고 싶다 low, 많이 걸어도 된다 high.
- lodging: 숙소를 이미 잡았으면 booked=true와 area(위치). 원하는 지역만 말하면 booked=false, area. style은 숙소 종류(호텔, 게스트하우스, 리조트, 한옥 등).
- localTransport: 렌터카 rental_car, 택시·그랩 taxi, 차 없다·대중교통 transit.
- notes: 일정에 반영해야 하는 그 밖의 말(예: "아이 낮잠 13:00~15:00", "첫 해외여행", "퇴근 후 출발").`;

export type ExtractInput = {
  /** 사용자의 새 말 */
  message: string;
  /** 지금까지 모인 조건 */
  conditions: TripConditions;
  /** 바로 앞에 AI가 물은 말(사용자가 그 답을 글로 썼을 수 있음) */
  lastQuestion?: string | null;
  today?: string;
};

export type ExtractUsage = { model: string; inputTokens: number; outputTokens: number; durationMs: number };

export class ExtractError extends Error {}

/** 오늘부터 3주 달력 한 줄(상대 날짜를 AI가 틀리지 않게) */
function calendar(today: string): string {
  return Array.from({ length: 21 }, (_, i) => {
    const d = addDays(today, i);
    return `${d.slice(5)}(${weekdayKo(d)})`;
  }).join(' ');
}

export function buildPrompt(input: ExtractInput): { system: string; user: string } {
  const today = input.today ?? todayKst();
  const known = JSON.stringify(input.conditions);
  const user = [
    `오늘: ${today}(${weekdayKo(today)})`,
    `달력: ${calendar(today)}`,
    `지금까지 조건: ${known}`,
    input.lastQuestion ? `바로 앞 질문: ${input.lastQuestion}` : null,
    `사용자의 새 말: ${input.message}`,
  ]
    .filter(Boolean)
    .join('\n');
  return { system: RULES, user };
}

type ResponsesBody = {
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string; refusal?: string }> }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string } | null;
};

export type ExtractResult = { patch: Partial<TripConditions>; usage: ExtractUsage };

/** OpenAI로 사용자 말 하나에서 조건을 뽑습니다(새로 말한 값만). */
export async function extractWithOpenAI(
  input: ExtractInput,
  opts: { apiKey: string; model: string; timeoutMs?: number },
): Promise<ExtractResult> {
  const { system, user } = buildPrompt(input);
  const started = Date.now();
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model,
      input: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      text: { format: { type: 'json_schema', name: 'trip_conditions', strict: true, schema: EXTRACT_SCHEMA } },
      store: false,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
  });
  const body = (await res.json().catch(() => ({}))) as ResponsesBody;
  if (!res.ok) throw new ExtractError(`OpenAI ${res.status}: ${body.error?.message ?? 'unknown error'}`);
  const content = body.output?.find((o) => o.type === 'message')?.content ?? [];
  const refusal = content.find((c) => c.type === 'refusal')?.refusal;
  if (refusal) throw new ExtractError(`OpenAI refusal: ${refusal}`);
  const text = content.find((c) => c.type === 'output_text')?.text;
  if (!text) throw new ExtractError('OpenAI: empty output');
  let patch: Partial<TripConditions>;
  try {
    patch = JSON.parse(text) as Partial<TripConditions>;
  } catch {
    throw new ExtractError('OpenAI: output is not JSON');
  }
  return {
    patch,
    usage: {
      model: opts.model,
      inputTokens: body.usage?.input_tokens ?? 0,
      outputTokens: body.usage?.output_tokens ?? 0,
      durationMs: Date.now() - started,
    },
  };
}
