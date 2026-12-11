/**
 * 조건 이해 실제 AI 확인 (WBS 3.2). 고정 시나리오 11개의 첫 입력을 실제 모델로 돌려
 * ① 뽑은 조건이 기대값과 맞는지 ② 필요한 칩만 묻는지 ③ 끝났을 때 조건이 채워지는지 봅니다.
 *
 *   npm run check:conditions              # 11개 모두
 *   npm run check:conditions -- D5 O4     # 고른 것만
 *   npm run check:conditions -- --ideal   # AI 없이 기대값으로(질문 흐름만 보기)
 *
 * AI는 앱과 같이 고릅니다: 개발은 Claude(ANTHROPIC_API_KEY 또는 `ant auth login`, 모델 ANTHROPIC_CHAT_MODEL 기본 claude-sonnet-5-5),
 * AI_PROVIDER=openai면 OpenAI(OPENAI_API_KEY, 모델 OPENAI_CHAT_MODEL 기본 gpt-6.1-terra). .env.local 또는 환경 변수.
 * 오늘 날짜는 시나리오 기준일(SCENARIO_TODAY)로 AI에 넘깁니다("이번 주말"·"모레"가 기대값과 같아지게).
 */
import { conditionLabels, emptyConditions, mergeConditions, normalizeConditions, type TripConditions } from '../src/lib/agent/conditions';
import { chatAi, extractConditions } from '../src/lib/agent/ai';
import type { ExtractUsage } from '../src/lib/agent/extract';
import { playScenario, SCENARIO_TODAY, SCENARIOS, type Scenario } from '../src/lib/agent/scenarios';
import type { Extractor } from '../src/lib/agent/turn';

process.loadEnvFile?.('.env.local');

const args = process.argv.slice(2);
const idealOnly = args.includes('--ideal');
const pick = new Set(args.filter((a) => !a.startsWith('--')));
const ai = chatAi();
if (!idealOnly && !ai.ready) {
  console.error(`${ai.provider} 키가 없습니다. .env.local에 넣거나 --ideal로 AI 없이 돌리세요.`);
  process.exit(1);
}

const today = SCENARIO_TODAY;
const norm = (p: Partial<TripConditions>) => normalizeConditions(mergeConditions(emptyConditions(), p), today);

/** 첫 입력에서 꼭 맞아야 하는 칸만 비교(말투 차이가 나는 관심사·메모는 빼고) */
function diffFirst(s: Scenario, got: TripConditions): string[] {
  const want = norm(s.ideal);
  const out: string[] = [];
  const eq = (name: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out.push(`${name}: 기대 ${JSON.stringify(b ?? null)} · 결과 ${JSON.stringify(a ?? null)}`);
  };
  eq('도시', got.destination?.city, want.destination?.city);
  eq('시작', got.startDate, want.startDate);
  eq('끝', got.endDate, want.endDate);
  eq('인원', got.travelers, want.travelers);
  eq('아이', [...got.children].sort(), [...want.children].sort());
  eq('1인 예산', got.budget?.perPerson, want.budget?.perPerson);
  if (want.budget && want.budget.scope !== 'unknown') eq('예산 범위', got.budget?.scope, want.budget.scope);
  eq('항공권', got.flight, want.flight);
  eq('숙소 잡음', got.lodging?.booked ?? null, want.lodging?.booked ?? null);
  eq('현지 이동', got.localTransport, want.localTransport);
  if (want.intercityMode && want.intercityMode !== 'flight') eq('가는 수단', got.intercityMode, want.intercityMode);
  eq('걷기', got.walking, want.walking);
  for (const t of ['departTime', 'arriveTime'] as const) {
    eq(`가는 편 ${t}`, got.outbound?.[t], want.outbound?.[t]);
    eq(`오는 편 ${t}`, got.inbound?.[t], want.inbound?.[t]);
  }
  return out;
}

function checkEnd(s: Scenario, c: TripConditions): string[] {
  const e = s.expect;
  const out: string[] = [];
  const eq = (name: string, a: unknown, b: unknown) => {
    if (b !== undefined && JSON.stringify(a ?? null) !== JSON.stringify(b)) out.push(`${name}: 기대 ${JSON.stringify(b)} · 결과 ${JSON.stringify(a ?? null)}`);
  };
  eq('도시', c.destination?.city, e.city);
  eq('시작', c.startDate, e.startDate);
  eq('끝', c.endDate, e.endDate);
  eq('인원', c.travelers, e.travelers);
  eq('1인 예산', c.budget?.perPerson ?? null, e.budgetPerPerson);
  eq('예산 범위', c.budget?.scope, e.budgetScope);
  eq('항공권', c.flight, e.flight);
  eq('출발', c.origin, e.origin);
  eq('가는 수단', c.intercityMode, e.intercityMode);
  return out;
}

let failed = 0;
let inTok = 0;
let outTok = 0;
for (const s of SCENARIOS.filter((x) => !pick.size || pick.has(x.id))) {
  let usage: ExtractUsage | null = null;
  let firstPatch: Partial<TripConditions> = {};
  const extractor: Extractor = idealOnly
    ? async () => s.ideal
    : async (a) => {
        const r = await extractConditions({ ...a }, ai);
        usage = r.usage;
        firstPatch = r.patch;
        return r.patch;
      };
  try {
    const { asked, result, unexpected } = await playScenario(s, extractor, today);
    const problems = [
      ...(idealOnly ? [] : diffFirst(s, norm(firstPatch)).map((d) => `첫 입력 ${d}`)),
      ...(unexpected ? [`필요 없는 질문: ${unexpected}`] : []),
      ...(asked.length > s.maxQuestions ? [`질문 ${asked.length}번(기준 ${s.maxQuestions}번 안)`] : []),
      ...(result.state.ready ? checkEnd(s, result.state.conditions).map((d) => `끝 ${d}`) : ['조건이 다 모이지 않음']),
    ];
    const u = usage as ExtractUsage | null;
    if (u) {
      inTok += u.inputTokens;
      outTok += u.outputTokens;
    }
    const meta = u ? ` · ${(u.durationMs / 1000).toFixed(1)}초, 토큰 ${u.inputTokens}/${u.outputTokens}` : '';
    console.log(`${problems.length ? '✖' : '✔'} ${s.id} 질문 ${asked.length}번 [${asked.join(' → ') || '없음'}]${meta}`);
    console.log(`   ${JSON.stringify(conditionLabels(result.state.conditions, result.state.defaults))}`);
    for (const p of problems) console.log(`   - ${p}`);
    if (problems.length) failed += 1;
  } catch (e) {
    failed += 1;
    console.log(`✖ ${s.id} 오류: ${e instanceof Error ? e.message : String(e)}`);
  }
}
if (!idealOnly) console.log(`\n${ai.provider} ${ai.model} · 토큰 합계 입력 ${inTok} / 출력 ${outTok}`);
console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
