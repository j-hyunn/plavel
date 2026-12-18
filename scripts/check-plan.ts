/**
 * 일정 생성 실제 확인 (WBS 3.4). 고정 시나리오 11개를 칩 답까지 마친 조건(AI 없이 ideal)으로
 * 실제 모델·카카오·구글·유튜브 DB를 써서 뼈대 → 일정을 만들고 봅니다.
 *   ① 지어낸 장소 0개: 일정의 모든 장소가 카카오·구글 장소 ID를 갖고, 후보 목록에 있던 곳
 *   ② 꼭 갈 곳 누락 0, ③ 일정이 있어야 하는 날이 비지 않음, ④ 뼈대 뒤 90초 안
 *
 *   ⑤ 수정 요청(시나리오 문서의 M4 예시): 화면과 같은 흐름(오케스트레이터 → 길잡이 → 고칠 날만)으로, 고친 날만 바뀌고 나머지 날은 그대로인지
 *   ⑥ 코드 검증(3.5): 영업시간 정보가 있는 곳 충돌 0, 한 구간 60분·하루 합계 기준 안, 예산을 넘으면 줄일 방법
 *
 *   npm run check:plan              # 11개 모두
 *   npm run check:plan -- D1 O1     # 고른 것만
 *   npm run check:plan -- --no-edit # 수정 요청은 건너뜀
 *   npm run check:plan -- --router  # 걸친 말(날짜 바꿀래·몇 시에 열어·인원 늘어남)이 맞게 갈리는지도(3.10)
 *   npm run check:plan -- --swap    # 장소 상세 "다른 곳으로 바꾸기"(4.8): 식당·카페·관광지 한 곳씩, 바꾼 뒤 검증 통과·일정에 없던 곳·20초 안
 *
 * 외부 API를 실제로 부릅니다(구글 장소 검색 시나리오당 7회+꼭 갈 곳 수, 카카오·TourAPI·경로).
 * AI는 앱과 같이 고릅니다(개발 Claude, AI_PROVIDER=openai면 OPENAI_API_KEY + OPENAI_PLAN_MODEL).
 */
import { planAi } from '../src/lib/agent/ai';
import { legLabel, placeKey, toMin, type TripPlan } from '../src/lib/agent/plan';
import { generatePlan } from '../src/lib/agent/agents';
import { revisePlan } from '../src/lib/agent/plan-revise';
import { swapPlace } from '../src/lib/agent/plan-swap';
import { applySwap, swapBlocked, swapItem } from '../src/lib/agent/swap';
import { issueScore, validatePlan } from '../src/lib/agent/validate';
import { createAgentContext } from '../src/lib/agent/harness';
import { readTurnRequest, runTripTurn } from '../src/lib/agent/orchestrator';
import { turnDeps } from '../src/lib/agent/turn-deps';
import type { TripState, TurnRequest } from '../src/lib/types';
import { userVideoCandidates, videoSummary } from '../src/lib/agent/user-video';
import { withoutYoutubeLinks } from '../src/lib/agent/youtube-link';
import { searchTravelVideos } from '../src/lib/collect/youtube';
import { createAdminClient } from '../src/lib/supabase/admin';
import { CONFIRM_DAYS, editCostKrw, estimateEditKrw, gaugeLimit, gaugePercent, videoCostKrw } from '../src/lib/billing/gauge';
import { dayLine } from '../src/lib/agent/skeleton';
import { placeholderWhy } from '../src/lib/agent/plan-check';
import { proposeSkeleton } from '../src/lib/agent/skeleton-ai';
import { playScenario, SCENARIO_TODAY, SCENARIOS } from '../src/lib/agent/scenarios';

// .env.local은 npm 스크립트의 --env-file로 읽음(공개 값 publicEnv가 가져올 때 정해지기 때문)

/** 시나리오별 수정 요청(docs/test-scenarios.md의 M4 예시) */
const EDITS: Record<string, string> = {
  D1: '둘째 날 저녁은 광안리 쪽으로 바꿔줘',
  D2: '셋째 날은 비 온대서 실내로 바꿔줘',
  D3: '둘째 날 오전에 불국사 넣어줘',
  O1: '둘째 날 오후는 시부야 대신 다이칸야마로',
  O3: '셋째 날은 아메리칸 빌리지 저녁으로 바꿔줘',
  O5: '하루는 베르사유 다녀오고 싶어',
};

const LIMIT_MS = 90_000;
const args = process.argv.slice(2);
const doEdit = !args.includes('--no-edit');
const doConfirm = args.includes('--confirm');
const doVideo = args.includes('--video');
const doRouter = args.includes('--router');
const doSwap = args.includes('--swap');
const SWAP_LIMIT_MS = 20_000;

/** 시나리오 날짜("이번 주말"·"모레")는 SCENARIO_TODAY 기준이라, 실제 오늘로 정리하면 지난 날짜가 옮겨져 틀이 바뀐 것으로 봄 */
const deps: typeof turnDeps = {
  ...turnDeps,
  concierge: (input, ctx) => turnDeps.concierge({ ...input, today: SCENARIO_TODAY }, ctx),
  route: (input, ctx) => turnDeps.route({ ...input, today: SCENARIO_TODAY }, ctx),
};

/** 화면과 같은 한 차례(오케스트레이터). 기록은 하지 않음. ctx로 쓴 AI 호출을 봄 */
async function turn(state: TripState, body: Omit<TurnRequest, 'state'>) {
  const ctx = createAgentContext({ ai: planAi(), purpose: 'router' });
  const { response } = await runTripTurn(readTurnRequest({ ...body, state } as Record<string, unknown>), ctx, deps);
  return { r: response, ctx };
}

/** 걸친 말(3.10): 일정 뒤의 말이 맞는 갈래로 가는지 */
const CROSS: Array<{ message: string; expect: (r: Awaited<ReturnType<typeof turn>>['r']) => string | null }> = [
  { message: '날짜 바꿀래', expect: (r) => (r.kind === 'question' && r.question?.id === 'dates' ? null : `날짜 칩을 안 물음(${r.kind}${r.question ? ` ${r.question.id}` : ''})`) },
  { message: '첫째 날 첫 장소는 몇 시에 열어?', expect: (r) => (r.kind === 'reply' ? null : `질문인데 ${r.kind}`) },
  { message: '친구 한 명 더 가게 됐어', expect: (r) => (r.kind === 'progress' && r.state.phase === 'planning' ? null : `인원이 늘었는데 처음부터 안 짬(${r.kind})`) },
];
const pick = new Set(args.filter((a) => !a.startsWith('--')));
const ai = planAi();
if (!ai.ready) {
  console.error(`${ai.provider} 키가 없습니다. .env.local에 넣으세요.`);
  process.exit(1);
}

const HOURS = {
  open: '',
  closed: ' ⚠영업시간 밖',
  unknown: ' (방문 전 확인)',
} as const;

let failed = 0;
console.log(`AI: ${ai.provider} ${ai.model}\n`);
for (const s of SCENARIOS) {
  if (pick.size && !pick.has(s.id)) continue;
  const { result } = await playScenario(s, async () => s.ideal, SCENARIO_TODAY);
  const c = result.state.conditions;
  const problems: string[] = [];
  try {
    const { skeleton } = await proposeSkeleton(c, { ai });
    const started = Date.now();
    const { plan, reply, usage } = await generatePlan(c, skeleton, { ai });
    const ms = Date.now() - started;
    const st = plan.stats;
    console.log(
      `${s.id} ${c.destination?.city} ${(ms / 1000).toFixed(1)}초 (후보 ${(st.ms.candidates / 1000).toFixed(1)} · AI ${(st.ms.ai / 1000).toFixed(1)} · 경로·영업 ${(st.ms.routes / 1000).toFixed(1)} · 검증·다시 짜기 ${(st.ms.check / 1000).toFixed(1)})`,
    );
    console.log(
      `  후보 ${st.candidates}곳(유튜브 ${st.youtubeCandidates}) · 호출 카카오 ${st.calls.kakao} 구글 ${st.calls.google} TourAPI ${st.calls.tourApi} 경로 ${st.calls.routes} · AI 입력 ${usage.reduce((a, u) => a + u.inputTokens, 0)} 출력 ${usage.reduce((a, u) => a + u.outputTokens, 0)}${usage.length > 1 ? `(다시 짜기 포함 ${usage.length}번)` : ''}`,
    );
    console.log(`  버림: 목록에 없는 번호 ${st.droppedUnknown} · 중복 ${st.droppedDuplicate} · 시간 초과 ${st.droppedOvertime}`);
    console.log(`  "${reply}"`);
    printPlan(plan, problems);
    printChecks(plan, c.destination!.isDomestic, problems);
    if (plan.missingMustVisit.length) problems.push(`꼭 갈 곳 빠짐: ${plan.missingMustVisit.join(', ')}`);
    if (ms > LIMIT_MS) problems.push(`${(ms / 1000).toFixed(1)}초(90초 넘음)`);

    const edit = EDITS[s.id];
    if (doEdit && edit) {
      const t = Date.now();
      const state: TripState = { ...result.state, phase: 'planned', skeleton, plan, tripId: null, gauge: null, videos: [], instant: null };
      let { r: tr, ctx: tctx } = await turn(state, { message: edit });
      // 여러 날이면 확인을 먼저 받음 → 같은 범위로 진행
      if (tr.kind === 'confirm' && tr.scope) {
        console.log(`  (확인 먼저: ${tr.scope.days.map((d) => d.day).join('·')}일차) → 진행`);
        const spent = tctx.spent();
        ({ r: tr, ctx: tctx } = await turn(state, { confirm: { message: edit, scope: tr.scope } }));
        tctx.spend(spent);
      }
      const ems = Date.now() - t;
      const r = { action: tr.kind === 'edit' ? 'edit' : tr.kind === 'reply' ? 'answer' : tr.kind, plan: tr.state.plan ?? plan, changed: tr.changed, usage: tctx.spent(), reply: tr.reply, scope: tr.scope };
      const routed = tctx.ledger.filter((x) => x.purpose === 'router').length;
      console.log(`  AI 호출 ${tctx.ledger.length}번(길잡이 ${routed} · ${tctx.ledger.map((x) => x.purpose).join(', ')})`);
      if (tr.kind === 'failed') problems.push(`수정 실패(${tr.error})`);
      const known = new Set(plan.days.flatMap((d) => d.items.map((i) => placeKey(i.place))));
      const fresh = r.plan.days.flatMap((d) => d.items).filter((i) => !known.has(placeKey(i.place))).length;
      console.log(
        `  수정 "${edit}" → ${r.action} ${(ems / 1000).toFixed(1)}초, 바뀐 날 ${r.changed.join(', ') || '없음'}, 새 장소 ${fresh}곳 · 후보 ${r.plan.stats.candidates} · 호출 카카오 ${r.plan.stats.calls.kakao} 구글 ${r.plan.stats.calls.google} · 버린 번호 ${r.plan.stats.droppedUnknown}`,
      );
      if (r.action === 'edit' && r.changed.length) {
        const domestic = c.destination!.isDomestic;
        if (!r.plan.stats) throw new Error('수정 결과에 stats 없음');
        const krw = editCostKrw({ usage: r.usage, googleSearches: r.plan.stats.calls.google, routes: r.plan.stats.calls.routes, domestic });
        console.log(`  게이지: ${krw}원 = 무료 ${gaugeLimit('free', domestic)}원의 ${gaugePercent(krw, gaugeLimit('free', domestic))}% (운영 단가 기준)`);
      }
      if (r.scope) console.log(`  범위: ${r.scope.days.map((d) => `${d.day}일차 ${d.areas.join('·')}`).join(' / ')} · 검색어 ${r.scope.searches.join(', ') || '없음'}`);
      console.log(`  "${r.reply}"`);
      for (const d of r.plan.days) {
        const before = plan.days.find((b) => b.day === d.day)!;
        const same = JSON.stringify(before.items.map((i) => [placeKey(i.place), i.start])) === JSON.stringify(d.items.map((i) => [placeKey(i.place), i.start]));
        if (!r.changed.includes(d.day) && !same) problems.push(`수정: 바뀐 날 목록에 없는 ${d.day}일차가 바뀜`);
      }
      // 이미 들어 있는 것을 넣어 달라는 등 바꿀 게 없으면 answer로 답할 수 있음(실패로 보지 않고 표시만)
      if (r.action === 'answer') console.log('  (바꿀 게 없다고 답함)');
      else if (r.action !== 'edit' || !r.changed.length) problems.push(`수정했는데 바뀐 날이 없음(${r.action})`);
      if (r.changed.length >= r.plan.days.filter((d) => d.kind !== 'travel').length && r.plan.days.length > 2) problems.push('수정: 모든 날이 바뀜');
      printPlan(
        {
          ...r.plan,
          days: r.plan.days.filter((d) => r.changed.includes(d.day)),
        },
        problems,
      );
      if (ems > LIMIT_MS) problems.push(`수정 ${(ems / 1000).toFixed(1)}초(90초 넘음)`);
    }
    if (doRouter) {
      const state: TripState = { ...result.state, phase: 'planned', skeleton, plan, tripId: null, gauge: null, videos: [], instant: null };
      for (const x of CROSS) {
        const t = Date.now();
        const { r: cr, ctx: cctx } = await turn(state, { message: x.message });
        const bad = x.expect(cr);
        console.log(`  걸친 말 "${x.message}" → ${cr.kind}${cr.question ? `(${cr.question.id})` : ''} ${((Date.now() - t) / 1000).toFixed(1)}초 · AI ${cctx.ledger.map((l) => l.purpose).join(', ')} · "${cr.reply.slice(0, 50)}"`);
        if (bad) problems.push(`걸친 말: ${bad}`);
        if (cctx.ledger.filter((l) => l.purpose === 'router').length !== 1) problems.push(`걸친 말 "${x.message}": 길잡이 호출이 1번이 아님`);
      }
    }
    // --confirm: 여러 날을 한 번에 고치는 말은 먼저 확인(confirm)을 받고, 확인한 범위로 다시 부르면 그 날들만 바뀌어야 함
    // --video: 그 도시 여행 영상 하나(아직 안 읽은 것)를 붙여 넣은 것처럼 "이 영상 반영해줘" → 영상 속 장소가 고친 날에 들어가야 함
    if (doVideo) {
      const city = c.destination!.city;
      const vid = await pickFreshVideo(`${city} 여행 브이로그`);
      if (!vid) console.log('  영상: 고를 영상을 못 찾음(유튜브 키·DB 확인)');
      else {
        const message = `이 영상 반영해줘 https://youtu.be/${vid.id}`;
        const tv = Date.now();
        const v = await userVideoCandidates([vid.id], c);
        const vms = Date.now() - tv;
        console.log(
          `  영상 "${vid.title.slice(0, 40)}" (${vid.id}) → 뽑은 곳 ${v.extracted} · 찾은 곳 ${v.matched} · ${(vms / 1000).toFixed(1)}초 · 읽기 ${videoCostKrw(v.cost)}원${v.otherCity ? ` · 다른 도시 ${v.otherCity}` : ''}${v.error ? ` · 오류 ${v.error}` : ''}`,
        );
        if (v.candidates.length) {
          const r = await revisePlan(c, skeleton, plan, withoutYoutubeLinks(message), { ai, video: v.candidates });
          const s = videoSummary(v, r.action === 'edit' ? r.plan : null);
          const domestic = c.destination!.isDomestic;
          // 바뀐 날이 있을 때만 줄어듦(API와 같은 규칙)
          const krw =
            r.action === 'edit' && r.changed.length ? editCostKrw({ usage: r.usage, googleSearches: r.plan.stats.calls.google, routes: r.plan.stats.calls.routes, domestic, video: v.cost }) : 0;
          console.log(`  → ${r.action}, 바뀐 날 ${r.changed.join(', ') || '없음'}, 넣은 영상 장소 ${s.used}곳 · 게이지 ${krw}원(무료의 ${gaugePercent(krw, gaugeLimit('free', domestic))}%)`);
          console.log(`  "${r.reply}"`);
          // 쉬는 날·동선 때문에 못 넣고 그 이유를 답하는 건 실패로 보지 않음(표시만). 지어낸 장소만 실패
          if (r.action !== 'edit' || !s.used) console.log(`  (영상 장소를 넣지 못함: ${r.action}, 일정 그대로 · 게이지 안 줄어듦)`);
          if (r.plan.stats.droppedUnknown) problems.push(`영상: 목록에 없는 번호 ${r.plan.stats.droppedUnknown}`);
          printPlan({ ...r.plan, days: r.plan.days.filter((d) => r.changed.includes(d.day)) }, problems);
          // 두 번째는 저장된 결과를 써서 Gemini 원가 0
          const again = await userVideoCandidates([vid.id], c);
          console.log(`  같은 영상 다시: Gemini 입력 ${again.cost.geminiInputTokens}토큰 · 찾은 곳 ${again.matched}`);
          if (again.cost.geminiInputTokens) problems.push('영상: 같은 영상을 다시 읽음');
        }
      }
    }
    // --swap: 식당·카페·관광지 한 곳씩 "다른 곳으로 바꾸기" → 고른 곳을 넣은 일정이 그날 검증을 다시 통과하는지(4.8)
    if (doSwap) {
      const inPlan = new Set(plan.days.flatMap((d) => d.items.map((i) => placeKey(i.place))));
      const slots = (['식당', '카페', '관광지'] as const)
        .map((cat) => plan.days.flatMap((d) => d.items.filter((i) => i.place.category === cat && !swapBlocked(i)).map((i) => ({ d, i })))[0])
        .filter(Boolean);
      for (const { d, i } of slots) {
        const t = Date.now();
        const r = await swapPlace(c, plan, d.day, i.candidateId);
        const ms = Date.now() - t;
        const before = issueScore(validatePlan(plan.days, c).filter((x) => x.day === d.day));
        console.log(`  바꾸기 ${d.day}일차 ${i.start} ${i.place.name}(${i.place.category}) → ${r.options.length}곳 ${(ms / 1000).toFixed(1)}초 · 카카오 ${r.calls.kakao} 구글 ${r.calls.google} TourAPI ${r.calls.tourApi} 경로 ${r.calls.routes}`);
        for (const o of r.options) {
          const to = swapItem(o)!;
          const after = validatePlan(applySwap(plan, o).days, c).filter((x) => x.day === d.day);
          console.log(`    · ${to.start}-${to.end} ${to.place.name} (${to.place.category}, ${to.place.provider}) — ${to.why}`);
          if (inPlan.has(placeKey(to.place))) problems.push(`바꾸기: 이미 일정에 있는 ${to.place.name}`);
          if (issueScore(after) > before) problems.push(`바꾸기: ${to.place.name}로 바꾸면 ${d.day}일차 문제가 늘어남(${after.map((x) => x.message).join(', ')})`);
          if (o.day.items.length !== d.items.length) problems.push(`바꾸기: ${to.place.name}로 바꾸면 ${d.day}일차 장소 수가 달라짐`);
        }
        if (ms > SWAP_LIMIT_MS) problems.push(`바꾸기 ${(ms / 1000).toFixed(1)}초(20초 넘음)`);
      }
    }
    if (doConfirm && plan.days.filter((d) => d.kind !== 'travel').length >= CONFIRM_DAYS) {
      const msg = '전체적으로 맛집 위주로 바꿔줘';
      const state: TripState = { ...result.state, phase: 'planned', skeleton, plan, tripId: null, gauge: null, videos: [], instant: null };
      const { r: first } = await turn(state, { message: msg });
      console.log(`  확인 "${msg}" → ${first.kind}${first.scope ? ` (${first.scope.days.map((d) => d.day).join('·')}일차)` : ''}`);
      if (first.kind !== 'confirm' || !first.scope) problems.push(`여러 날 수정인데 확인을 안 물음(${first.kind})`);
      else {
        if (first.changed.length) problems.push('확인 전에 일정이 바뀜');
        const { r: second, ctx: sctx } = await turn(state, { confirm: { message: msg, scope: first.scope } });
        const asked = first.scope.days.map((d) => d.day);
        const domestic = c.destination!.isDomestic;
        const sp = second.state.plan ?? plan;
        const krw = second.kind === 'edit' ? editCostKrw({ usage: sctx.spent(), googleSearches: sp.stats.calls.google, routes: sp.stats.calls.routes, domestic }) : 0;
        console.log(
          `  확인 뒤 → ${second.kind}, 바뀐 날 ${second.changed.join(', ') || '없음'} · 게이지 ${krw}원(무료의 ${gaugePercent(krw, gaugeLimit('free', domestic))}%) · 미리 보인 값 ${estimateEditKrw(asked.length, domestic)}원`,
        );
        if (second.kind !== 'edit') problems.push(`확인 뒤 고치지 않음(${second.kind})`);
        if (second.changed.some((d) => !asked.includes(d))) problems.push('확인한 날 밖이 바뀜');
      }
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
console.log(failed ? `실패 ${failed}개` : '모두 통과');
process.exit(failed ? 1 : 0);

/** 아직 DB에 없는 그 도시 여행 영상 하나 */
async function pickFreshVideo(query: string) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const { videos } = await searchTravelVideos(query, null, key);
  const ids = videos.map((v) => v.id);
  const { data } = await createAdminClient().from('videos').select('id').in('id', ids);
  const known = new Set((data ?? []).map((d) => d.id as string));
  return videos.find((v) => !known.has(v.id) && (v.durationSeconds ?? 0) <= 20 * 60) ?? null;
}

/** 3.5 검증: 남은 영업시간 충돌(정보 있는 곳)·무리한 이동 0건, 예산을 넘으면 줄일 방법이 있어야 함 */
function printChecks(plan: TripPlan, domestic: boolean, problems: string[]) {
  const k = plan.checks;
  console.log(
    `  검증: 처음 문제 ${k.found}건 · 다시 짠 날 ${k.rewritten.join(', ') || (k.rejected ? `없음(${k.rejected})` : '없음')} · 영업시간 밖이라 뺀 곳 ${k.removed.join(', ') || '없음'} · 이동이 길거나 장소가 많아 뺀 곳 ${k.trimmed.join(', ') || '없음'} · 빈 시간 채운 곳 ${k.filled?.join(', ') || '없음'} · 메뉴 겹쳐 바꾼 곳 ${k.swapped?.join(', ') || '없음'} · 영업시간 밖이라 바꾼 곳 ${k.replaced?.join(', ') || '없음'} · 저녁으로 옮긴 곳 ${k.moved?.join(', ') || '없음'} · 남은 문제 ${k.issues.length}건`,
  );
  for (const i of k.issues) console.log(`    ⚠ ${i.message}${i.mustVisit ? ' (꼭 갈 곳)' : ''}`);
  const hours = k.issues.filter((i) => i.kind === 'hours');
  if (hours.length) problems.push(`${domestic ? '국내' : '해외'} 영업시간 충돌 ${hours.length}건`);
  const rest = k.issues.filter((i) => i.kind === 'rest');
  if (rest.length) problems.push(`낮잠 시간 겹침 ${rest.length}건`);
  const many = k.issues.filter((i) => i.kind === 'too_many');
  if (many.length) problems.push(`아이 동반 장소 수 초과 ${many.length}건`);
  // 숙소에서 먼 날은 숙소 위치가 대략값이라 알림만(실패로 세지 않음). 빈 날은 printPlan이 셈
  const meals = k.issues.filter((i) => i.kind === 'meals');
  if (meals.length) problems.push(`먹는 곳 몰림 ${meals.length}건`);
  const menus = k.issues.filter((i) => i.kind === 'menu');
  if (menus.length) problems.push(`같은 메뉴 겹침 ${menus.length}건`);
  const nights = k.issues.filter((i) => i.kind === 'night');
  if (nights.length) problems.push(`밤에 가는 곳을 낮에 ${nights.length}건`);
  const moves = k.issues.filter((i) => !['hours', 'empty', 'rest', 'too_many', 'meals', 'menu', 'night', 'anchor_far'].includes(i.kind));
  const far = k.issues.filter((i) => i.kind === 'anchor_far');
  if (far.length) console.log(`    숙소에서 먼 날(알림만): ${far.length}건`);
  // 90분 넘는 빈 시간(낮잠 빼고)이 남았는지: 검수 4번
  const gaps = plan.days.flatMap((d) => d.items.slice(1).map((it, i) => {
    const prev = d.items[i];
    const gap = toMin(it.start) - toMin(prev.end) - (prev.legToNext?.durationMin ?? 0);
    return gap > 150 ? `${d.day}일차 ${prev.end}~${it.start}` : null;
  })).filter(Boolean);
  if (gaps.length) console.log(`    빈 시간 2시간 30분 넘음: ${gaps.join(', ')}`);
  if (moves.length) problems.push(`무리한 이동 ${moves.length}건`);
  const b = plan.budget;
  if (!b) return;
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
  const lines = b.lines.map((l) => `${l.label} ${l.excluded ? `(${l.excluded})` : won(l.perPersonKrw)}${l.counted || l.excluded ? '' : '(예산 밖)'}${l.local ? ` [${l.local.amount.toLocaleString('ko-KR')} ${l.local.currency}]` : ''}`);
  console.log(`  예산(1인): ${lines.join(' · ')}`);
  console.log(`    합계 ${won(b.totalKrw)}${b.limitKrw ? ` / 예산 ${won(b.limitKrw)}${b.overKrw ? ` → ${won(b.overKrw)} 넘음` : ' 안'}` : ' (예산 정하지 않음)'}${b.rate ? ` · 1${b.rate.currency}=${b.rate.krw}원${b.rate.fallback ? '(대략값)' : ''}` : ''}`);
  for (const l of b.lines.filter((x) => x.key === 'food' || x.key === 'entrance')) console.log(`    ${l.label}: ${l.note}`);
  for (const t of b.tips) console.log(`    · ${t}`);
  if (b.overKrw && !b.tips.length) problems.push('예산을 넘었는데 줄일 방법이 없음');
}

function printPlan(plan: TripPlan, problems: string[]) {
  for (const d of plan.days) {
    console.log(`  ${dayLine({ ...d, mustVisit: [] })}  [${d.note}]`);
    if (d.kind !== 'travel' && d.kind !== 'evening' && !d.items.length) problems.push(`${d.day}일차가 비었음`);
    // 검수 9번: 지역 이름은 한국어 표기(로마자가 남으면 알림만)
    const latin = d.areas.filter((a) => /[A-Za-z]{3,}/.test(a));
    if (latin.length) console.log(`    지역 이름 로마자(알림만): ${latin.join(', ')}`);
    const anchorLine = (a: NonNullable<typeof d.fromAnchor>, side: string) =>
      console.log(`    ${side} ${a.name} · ${legLabel(a.leg)}${a.leg.durationMin > 60 ? ' ⚠60분 넘음' : ''}`);
    if (d.point) console.log(`    포인트: ${d.point}`);
    if (d.fromAnchor) anchorLine(d.fromAnchor, '⇢ 출발');
    if (d.fromAnchor?.tip) console.log(`      ${d.fromAnchor.tip}`);
    for (const it of d.items) {
      if (!it.place.providerPlaceId) problems.push(`ID 없는 장소: ${it.place.name}`);
      if (placeholderWhy(it.why)) problems.push(`고른 이유가 자리표시 글: ${it.place.name} "${it.why}"`);
      const yt = it.youtube ? ` ▶${it.youtube.mentions}` : '';
      console.log(`    ${it.start}-${it.end} ${it.mustVisit ? '★' : ''}${it.place.name} (${it.place.category}, ${it.place.provider})${yt}${HOURS[it.hours]} — ${it.why}`);
      if (it.does || it.tip) console.log(`      하는 것: ${it.does ?? '-'}${it.tip ? ` · 팁: ${it.tip}` : ''}`);
      const l = it.legToNext;
      if (l) console.log(`      ↓ ${legLabel(l)}${l.fare ? ` ${l.fare.amount.toLocaleString('ko-KR')} ${l.fare.currency}${l.fare.estimated ? '(추정)' : ''}` : ''}${l.durationMin > 60 ? ' ⚠60분 넘음' : ''}`);
    }
    if (d.toAnchor) anchorLine(d.toAnchor, '⇢ 도착');
  }
}
