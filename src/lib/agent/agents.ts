import 'server-only';
import { extractConditions, planAi, type ChatAi } from './ai';
import { estimateBudget, type BudgetOverride, type TripBudget } from './budget';
import type { TripConditions } from './conditions';
import type { ExtractInput } from './extract';
import { createAgentContext, runAgent, type Agent, type AgentContext } from './harness';
import { composePlanReply, type PlanDay, type RawCandidate, type ReviseScope, type TripPlan } from './plan';
import { assemblePlan, budgetRates, draftPlanDays, gatherPlanCandidates, planWeather, type PlanDraftDays, type PlanPool, type PlanResult } from './plan-ai';
import { checkAndFix, type CheckInput, type CheckResult } from './plan-check';
import { revisePlan, type ReviseResult } from './plan-revise';
import { swapPlace, type SwapResult } from './plan-swap';
import type { TurnResult } from './questions';
import type { TripSkeleton } from './skeleton';
import { proposeSkeleton, type SkeletonResult } from './skeleton-ai';
import { routeMessage, type RouteInput, type RouteResult } from './router';
import { runTurn, type TurnInput } from './turn';

/**
 * 역할별 에이전트 7개 (WBS 3.8 하네스 1/4, 설계 docs/service/dev/harness.md).
 * 지금 함수를 같은 계약(`Agent.run(input, ctx)`)으로 감싼 것이라 일정 품질·AI 호출 수는 그대로입니다.
 * AI를 부른 에이전트는 쓴 호출을 `ctx.spend`로 넘기고, API는 차례 끝에 `logSpent(ctx)` 한 번으로 기록합니다.
 * 단계를 잇는 순서(새 일정: 장소 수집 → 일정 작성 → 검수 → 예산)는 아래 planTrip. 서버 오케스트레이터(2/4)가 이 함수들을 부르게 됩니다.
 */

type Rates = Awaited<ReturnType<typeof budgetRates>>;

/** 길잡이(Router), 일정 전: 사용자 말 하나에서 새로 말한 조건 조각만 뽑음(조건 이해) */
export const routerAgent: Agent<ExtractInput, Partial<TripConditions>> = {
  name: 'router',
  async run(input, ctx) {
    const r = await extractConditions(input, ctx.ai);
    ctx.spend(r.usage, { agent: 'router' });
    return r.patch;
  },
};

/**
 * 길잡이(Router), 일정 뒤: 말 하나를 AI 1번으로 가름(조건 변경·일정 수정·답 + 조건 조각 + 고칠 날, 3.10).
 * 예전의 조건 이해 + 수정 범위 호출 2번을 합침. 기록 목적은 router
 */
export const routeAgent: Agent<RouteInput, RouteResult> = {
  name: 'router',
  async run(input, ctx) {
    const r = await routeMessage(input, ctx.ai);
    ctx.spend(r.usage, { agent: 'router', purpose: 'router' });
    return r;
  },
};

/** 대화 입력. patch가 있으면(길잡이가 이미 뽑음) AI를 다시 부르지 않고 그 조각을 씀 */
export type ConciergeInput = TurnInput & { patch?: Partial<TripConditions> | null };

/** 대화(Concierge): 칩 답은 코드로 반영하고, 글이 있으면 길잡이에게 맡긴 뒤 다음 질문·기본값을 정함 */
export const conciergeAgent: Agent<ConciergeInput, TurnResult> = {
  name: 'concierge',
  run({ patch, ...input }, ctx) {
    return runTurn(input, patch ? async () => patch : (args) => runAgent(routerAgent, args, ctx));
  },
};

/** 지역 설계: 날짜별 지역 뼈대(revise가 있으면 그 뼈대를 말대로 고침) */
export const areaAgent: Agent<{ conditions: TripConditions; revise?: { skeleton: TripSkeleton; message: string } | null }, SkeletonResult> = {
  name: 'area',
  async run({ conditions, revise }, ctx) {
    const r = await proposeSkeleton(conditions, { ai: ctx.ai, revise });
    ctx.spend(r.usage, { agent: 'area' });
    return r;
  },
};

/** 장소 수집(Scout): 유튜브 DB·카카오·구글·사용자 영상에서 번호 붙은 후보 + 공항·역·숙소. AI 없음 */
export const scoutAgent: Agent<{ conditions: TripConditions; skeleton: TripSkeleton; extra?: RawCandidate[] }, PlanPool> = {
  name: 'scout',
  run({ conditions, skeleton, extra }) {
    return gatherPlanCandidates(conditions, skeleton, extra ?? []);
  },
};

/** 일정 작성: 후보 번호로 날마다 순서·시각(목록에 없는 번호는 코드가 버림) + 영업시간·이동 구간·시간표 */
export const dayAgent: Agent<{ conditions: TripConditions; skeleton: TripSkeleton; pool: PlanPool; timeoutMs?: number }, PlanDraftDays> = {
  name: 'day',
  async run({ conditions, skeleton, pool, timeoutMs }, ctx) {
    const r = await draftPlanDays(conditions, skeleton, pool, ctx.ai, timeoutMs);
    ctx.spend(r.usage, { agent: 'day' });
    return r;
  },
};

/** 검수가 AI로 다시 짜려면 남아 있어야 하는 시간. 이보다 적으면 코드 수정만(rewrite: false와 같음) */
export const CHECK_REWRITE_MIN_MS = 20_000;

/** 검수(Checker): 검증 → 문제 난 날만 1번 다시 짜기 → 남은 문제는 코드가 고침 */
export const checkerAgent: Agent<Omit<CheckInput, 'ai'>, CheckResult> = {
  name: 'checker',
  async run(input, ctx) {
    const late = ctx.remainingMs() < CHECK_REWRITE_MIN_MS;
    if (late && input.rewrite !== false) ctx.trace('checker:skip_rewrite', { remainingMs: ctx.remainingMs() });
    const r = await checkAndFix({ ...input, ai: ctx.ai, rewrite: late ? false : input.rewrite });
    ctx.spend(r.usage, { agent: 'checker' });
    return r;
  },
};

/**
 * 예산: 1인 추정 + 넘으면 줄일 방법. 환율은 미리 읽기 시작한 걸 받거나(rates) 여기서 읽음. AI 없음.
 * override: 예산 탭에서 넣은 실제 가격(4.4). 다시 셀 땐 지금 일정의 `budget.override`를 넘김
 */
export const budgetAgent: Agent<{ conditions: TripConditions; days: PlanDay[]; lodging: TripSkeleton['lodging']; rates?: Rates | Promise<Rates>; override?: BudgetOverride }, TripBudget | null> = {
  name: 'budget',
  async run({ conditions, days, lodging, rates, override }) {
    return estimateBudget(conditions, days, lodging, { rates: await (rates ?? budgetRates(conditions)), override });
  },
};

/**
 * 다른 곳으로 바꾸기(4.8): 일정의 한 칸을 근처 같은 종류로 바꿀 곳(검증 통과한 것만). AI 없음, 수정 게이지 안 씀
 */
export const swapAgent: Agent<{ conditions: TripConditions; plan: TripPlan; day: number; candidateId: string }, SwapResult> = {
  name: 'swap',
  run({ conditions, plan, day, candidateId }) {
    return swapPlace(conditions, plan, day, candidateId);
  },
};

export type PlanTripInput = { conditions: TripConditions; skeleton: TripSkeleton; extra?: RawCandidate[]; rewrite?: boolean; timeoutMs?: number };

/** 새 일정 한 차례: 장소 수집(환율·날씨는 동시에) → 일정 작성 → 검수 → 예산. usage는 이번 차례에 쓴 AI 호출 */
export async function planTrip(input: PlanTripInput, ctx: AgentContext): Promise<PlanResult> {
  const t0 = Date.now();
  const { conditions: c, skeleton } = input;
  const rates = budgetRates(c);
  const weather = planWeather(c, skeleton.days.map((d) => d.date));
  const pool = await runAgent(scoutAgent, { conditions: c, skeleton, extra: input.extra }, ctx);
  const drafted = await runAgent(dayAgent, { conditions: c, skeleton, pool, timeoutMs: input.timeoutMs }, ctx);
  const checked = await runAgent(
    checkerAgent,
    { c, skeleton, candidates: pool.candidates, days: drafted.done.days, cache: drafted.cache, anchors: pool.anchors, rewrite: input.rewrite },
    ctx,
  );
  const budget = await runAgent(budgetAgent, { conditions: c, days: checked.days, lodging: skeleton.lodging, rates }, ctx);
  const plan: TripPlan = assemblePlan({ c, skeleton, pool, drafted, checked, budget, weather: await weather, totalMs: Date.now() - t0 });
  // 이렇게 짠 이유 + 날마다(최종 일정의 point) + 꼭 챙길 곳(검수가 뺀 곳은 빠짐) + 예산
  return { plan, reply: composePlanReply(drafted.replyParts, plan.days, plan.budget), usage: ctx.spent() };
}

export type ReviseTripInput = {
  conditions: TripConditions;
  skeleton: TripSkeleton;
  plan: TripPlan;
  message: string;
  scope?: ReviseScope;
  confirmDays?: number;
  video?: RawCandidate[];
};

/**
 * 일정 부분 수정 한 차례. 지금은 revisePlan(범위 판단 → 수집 → 고칠 날만 작성 → 검수 → 예산)을 통째로 감쌈.
 * 일정 화면(오케스트레이터)은 길잡이가 정한 범위(scope)를 넘겨 범위 판단을 건너뜀(3.10). 범위 판단을 하는 건 단계 API와 영상 링크 수정뿐. 기록 목적은 결과를 보고 정함: 실제로 고쳤으면 edit, 아니면(답·확인·조건 안내) edit_scope.
 */
export async function reviseTrip(input: ReviseTripInput, ctx: AgentContext): Promise<ReviseResult> {
  ctx.trace('revise:start');
  let r: ReviseResult;
  try {
    r = await revisePlan(input.conditions, input.skeleton, input.plan, input.message, { ai: ctx.ai, scope: input.scope, confirmDays: input.confirmDays, video: input.video });
  } catch (e) {
    ctx.trace('revise:failed', String(e instanceof Error ? e.message : e).slice(0, 200));
    throw e;
  }
  ctx.spend(r.usage, { purpose: r.action === 'edit' ? 'edit' : 'edit_scope' });
  ctx.trace('revise:done', { action: r.action, changed: r.changed });
  return r;
}

/** 에이전트 밖(검수 스크립트)에서 새 일정 한 번. 기록은 하지 않음 */
export function generatePlan(c: TripConditions, skeleton: TripSkeleton, opts: { ai?: ChatAi; timeoutMs?: number; extra?: RawCandidate[]; rewrite?: boolean } = {}): Promise<PlanResult> {
  const ctx = createAgentContext({ ai: opts.ai ?? planAi(), purpose: 'plan' });
  return planTrip({ conditions: c, skeleton, extra: opts.extra, rewrite: opts.rewrite, timeoutMs: opts.timeoutMs }, ctx);
}
