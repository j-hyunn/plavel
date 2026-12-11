/**
 * 날짜별 지역 뼈대 실제 AI 확인 (WBS 3.3). 고정 시나리오 11개를 칩 답까지 마친 조건(AI 없이 ideal)으로
 * 실제 모델에 뼈대를 받아 ① 10초 안인지 ② 꼭 갈 곳이 다 들어갔는지 ③ 수정 요청이 반영되는지 봅니다.
 *
 *   npm run check:skeleton              # 11개 모두
 *   npm run check:skeleton -- O2 O5     # 고른 것만
 *   npm run check:skeleton -- --no-edit # 수정 요청은 건너뜀
 *
 * AI는 앱과 같이 고릅니다(개발 Claude: ANTHROPIC_API_KEY 또는 `ant auth login`, AI_PROVIDER=openai면 OPENAI_API_KEY).
 */
import { chatAi } from '../src/lib/agent/ai';
import { dayLine, type TripSkeleton } from '../src/lib/agent/skeleton';
import { proposeSkeleton } from '../src/lib/agent/skeleton-ai';
import { playScenario, SCENARIO_TODAY, SCENARIOS } from '../src/lib/agent/scenarios';

process.loadEnvFile?.('.env.local');

/** 시나리오별 수정 요청(뼈대 단계에서 할 만한 말). M4 수정 예시 중 날짜·지역을 옮기는 것 */
const EDITS: Record<string, string> = {
  D1: '둘째 날 저녁은 광안리 쪽으로 바꿔줘',
  O1: '둘째 날 오후는 시부야 대신 다이칸야마로',
  O2: '교토 가는 날을 금요일로 옮겨줘',
  O3: '셋째 날은 아메리칸 빌리지 저녁으로 바꿔줘',
  O5: '하루는 베르사유 다녀오고 싶어',
};

const LIMIT_MS = 10_000;
const args = process.argv.slice(2);
const pick = new Set(args.filter((a) => !a.startsWith('--')));
const doEdit = !args.includes('--no-edit');
const ai = chatAi();
if (!ai.ready) {
  console.error(`${ai.provider} 키가 없습니다. .env.local에 넣으세요.`);
  process.exit(1);
}

const print = (s: TripSkeleton) => {
  for (const d of s.days) console.log(`    ${dayLine(d)}${d.mustVisit.length ? ` ★${d.mustVisit.join('·')}` : ''}${d.theme ? ` — ${d.theme}` : ''}  [${d.note}]`);
  if (s.lodging) console.log(`    숙소: ${s.lodging.area}${s.lodging.reason ? ` (${s.lodging.reason})` : ''}`);
};

let failed = 0;
const times: number[] = [];
console.log(`AI: ${ai.provider} ${ai.model}\n`);
for (const s of SCENARIOS) {
  if (pick.size && !pick.has(s.id)) continue;
  const { result } = await playScenario(s, async () => s.ideal, SCENARIO_TODAY);
  const c = result.state.conditions;
  const problems: string[] = [];
  try {
    const started = Date.now();
    const r = await proposeSkeleton(c, { ai });
    const ms = Date.now() - started;
    times.push(ms);
    if (ms > LIMIT_MS) problems.push(`${(ms / 1000).toFixed(1)}초(10초 넘음)`);
    if (r.skeleton.unassigned.length) problems.push(`꼭 갈 곳 빠짐: ${r.skeleton.unassigned.join(', ')}`);
    console.log(`${s.id} ${c.destination?.city} ${(ms / 1000).toFixed(1)}초 · 입력 ${r.usage.inputTokens} 출력 ${r.usage.outputTokens}`);
    console.log(`  "${r.reply}"`);
    print(r.skeleton);

    const edit = EDITS[s.id];
    if (doEdit && edit) {
      const t = Date.now();
      const e = await proposeSkeleton(c, { ai, revise: { skeleton: r.skeleton, message: edit } });
      const ems = Date.now() - t;
      times.push(ems);
      if (ems > LIMIT_MS) problems.push(`수정 ${(ems / 1000).toFixed(1)}초(10초 넘음)`);
      if (!e.changed.length) problems.push('수정했는데 바뀐 날이 없음');
      console.log(`  수정 "${edit}" → ${(ems / 1000).toFixed(1)}초, 바뀐 날 ${e.changed.join(', ') || '없음'}`);
      console.log(`  "${e.reply}"`);
      print(e.skeleton);
    }
  } catch (err) {
    problems.push(String(err));
  }
  if (problems.length) {
    failed++;
    console.log(`  ✗ ${problems.join(' / ')}`);
  } else console.log('  ✓');
  console.log();
}
if (times.length) {
  const sorted = [...times].sort((a, b) => a - b);
  console.log(`호출 ${times.length}번 · 중간 ${(sorted[Math.floor(sorted.length / 2)] / 1000).toFixed(1)}초 · 최대 ${(sorted.at(-1)! / 1000).toFixed(1)}초`);
}
console.log(failed ? `실패 ${failed}개` : '모두 통과');
process.exit(failed ? 1 : 0);
