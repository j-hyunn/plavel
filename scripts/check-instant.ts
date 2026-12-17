/**
 * 즉석 유튜브 검색(4.6c) 실제 확인. 수집 안 된 여행지로 조건 → 뼈대 → 영상 찾기(youtube) → 일정을 실제 API로 돌립니다.
 *   npm run check:instant                 # 교토(해외, O2 조건에서 여행지만 바꿈)
 *   npm run check:instant -- --city 통영   # 국내(D1 조건에서 여행지만 바꿈, KTX 대신 고속버스)
 *   npm run check:instant -- --city 나고야 --overseas
 * 유튜브 검색(여행지마다 30일에 한 번, 1번에 100단위)·Gemini·카카오·구글·일정 AI를 실제로 쓰고, 찾은 영상은 운영 DB에 남습니다.
 * 확인: youtube 단계가 따로 한 차례로 돌고, 일정에 즉석 영상 장소가 들어가고, 일정 차례가 90초 안.
 */
import { createAgentContext } from '../src/lib/agent/harness';
import { planAi } from '../src/lib/agent/ai';
import { readTurnRequest, runTripTurn } from '../src/lib/agent/orchestrator';
import { playScenario, SCENARIO_TODAY, SCENARIOS } from '../src/lib/agent/scenarios';
import { turnDeps } from '../src/lib/agent/turn-deps';
import type { TripState } from '../src/lib/types';

const args = process.argv.slice(2);
const cityArg = args.includes('--city') ? args[args.indexOf('--city') + 1] : '교토';
// --city로 고르면 국내, 해외 도시는 --overseas를 함께(일본 도시로 봄)
const domestic = args.includes('--city') && !args.includes('--overseas');

const base = SCENARIOS.find((s) => s.id === (domestic ? 'D1' : 'O2'))!;
const { result } = await playScenario(base, async () => base.ideal, SCENARIO_TODAY);
const c = {
  ...result.state.conditions,
  destination: { city: cityArg, country: domestic ? 'KR' : 'JP', isDomestic: domestic },
  mustVisit: [],
  lodging: { booked: false, area: null, style: null },
  ...(domestic ? { intercityMode: 'express_bus' as const, outbound: { ...result.state.conditions.outbound!, from: null, to: null }, inbound: { ...result.state.conditions.inbound!, from: null, to: null } } : {}),
};
let state: TripState = { ...result.state, conditions: c, phase: 'planning', ready: true, skeleton: null, plan: null, tripId: null, gauge: null, videos: [], instant: null };

console.log(`${cityArg}(${domestic ? '국내' : '해외'}) ${c.startDate}~${c.endDate} · AI ${planAi().provider}\n`);
const problems: string[] = [];
let sawYoutube = false;
for (let i = 0; i < 6; i++) {
  const ctx = createAgentContext({ ai: planAi(), purpose: 'plan', userId: null });
  const t = Date.now();
  const { response: r } = await runTripTurn(readTurnRequest({ state, continue: true }), ctx, turnDeps);
  const ms = Date.now() - t;
  const yt = ctx.steps.find((s) => s.step === 'youtube:result');
  console.log(`차례 ${i + 1}: ${r.stage} ${r.kind} ${(ms / 1000).toFixed(1)}초${yt ? ` · 즉석 ${JSON.stringify(yt.data)}` : ''}`);
  if (r.stage === 'youtube') sawYoutube = true;
  if (r.stage === 'plan' && ms > 90_000) problems.push(`일정 차례 ${(ms / 1000).toFixed(1)}초(90초 넘음)`);
  state = r.state;
  if (!r.continue) {
    if (r.kind !== 'plan') problems.push(`일정이 안 나옴(${r.kind} ${r.error ?? ''})`);
    break;
  }
}

const ids = new Set(state.instant?.videoIds ?? []);
console.log(`\n즉석 영상: ${[...ids].map((id) => `https://youtu.be/${id}`).join(' ') || '없음'}`);
const items = state.plan?.days.flatMap((d) => d.items) ?? [];
const fromInstant = items.filter((it) => it.youtube && ids.has(it.youtube.videoId));
const fromYoutube = items.filter((it) => it.youtube);
console.log(`일정 장소 ${items.length}곳 · 유튜브 출처 ${fromYoutube.length}곳 · 그중 즉석 영상 ${fromInstant.length}곳`);
for (const it of fromYoutube) console.log(`  - ${it.place.name} (${it.place.category}) ${it.youtube!.url}${ids.has(it.youtube!.videoId) ? ' [즉석]' : ''}`);
if (!sawYoutube && !ids.size) problems.push('youtube 단계가 안 돎(이미 데이터가 있거나 키 없음일 수 있음)');
if (ids.size && !fromInstant.length) problems.push('즉석 영상 장소가 일정에 하나도 안 들어감');
console.log(problems.length ? `\n확인할 것:\n${problems.map((p) => `- ${p}`).join('\n')}` : '\n통과');
process.exit(problems.length ? 1 : 0);
