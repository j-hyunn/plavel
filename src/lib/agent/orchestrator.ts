import { CONFIRM_DAYS, editCostKrw, estimateEditKrw, gaugeLimit, gaugePercent, type Gauge } from '@/lib/billing/gauge';
import type { TripPhase, TripState, TurnKind, TurnResponse, TurnStage, PlanErrorCode, VideoSummary } from '@/lib/types';
import type { ChatAi } from './ai';
import type { PlanTripInput, ReviseTripInput } from './agents';
import { emptyConditions, type DefaultField, type TripConditions } from './conditions';
import type { AgentContext } from './harness';
import { AiCallError } from './llm';
import { needsFullReplan, readPlan, readReviseScope, type ReviseScope, type TripPlan } from './plan';
import type { PlanResult } from './plan-ai';
import type { ReviseResult } from './plan-revise';
import type { ChipAnswers, QuestionId, TurnResult } from './questions';
import { dayFrames, readSkeleton, SkeletonShapeError, type TripSkeleton } from './skeleton';
import type { SkeletonResult } from './skeleton-ai';
import type { TurnInput } from './turn';
import type { UserVideoResult } from './user-video';
import { MAX_USER_VIDEOS, withoutYoutubeLinks, youtubeIdsIn } from './youtube-link';

/**
 * 서버 오케스트레이터 (WBS 3.9 하네스 2/4, 설계 docs/service/dev/harness.md "오케스트레이터의 한 차례").
 * 화면이 보낸 상태(TripState)와 말·칩 답 하나를 보고 다음에 부를 에이전트를 코드로 정합니다(AI가 순서를 고르지 않음).
 *  - 말·칩 답: 대화(concierge, 글이면 길잡이) → 조건이 다 모이면 planning으로 넘기고 continue
 *    일정이 있는데 틀(날짜·인원 등)이 그대로면 고칠 날만(수정), 틀이 바뀌면 처음부터 planning
 *    일정이 있을 때 유튜브 링크는 조건 이해 없이 바로 수정
 *  - continue(planning): 뼈대가 없거나 날짜가 안 맞으면 지역 설계 한 단계, 있으면 일정(장소 수집 → 작성 → 검수 → 예산)
 *    실패해도 그 단계까지의 상태(뼈대)를 남겨 다음 continue가 멈춘 단계부터 이어 감
 *  - confirm: 여러 날 수정 확인을 받은 범위로 바로 수정
 * 한 차례에 한 단계만 돌아서 화면이 단계마다 진행을 보여 줄 수 있고(스트리밍은 4/4), 요청 하나가 짧게 끝납니다.
 * 에이전트·DB는 deps로 받아 네트워크 없이 테스트합니다(orchestrator.test.ts). 실제 연결은 turn-deps.ts.
 */

export type TurnDeps = {
  ai: { chat(): ChatAi; plan(): ChatAi };
  concierge(input: TurnInput, ctx: AgentContext): Promise<TurnResult>;
  area(input: { conditions: TripConditions }, ctx: AgentContext): Promise<SkeletonResult>;
  plan(input: PlanTripInput, ctx: AgentContext): Promise<PlanResult>;
  revise(input: ReviseTripInput, ctx: AgentContext): Promise<ReviseResult>;
  userVideos(videoIds: string[], c: TripConditions, who: { userId: string | null; tripId: string | null }): Promise<UserVideoResult>;
  videoSummary(r: UserVideoResult, plan: TripPlan | null): VideoSummary;
  videoFailText(r: UserVideoResult, city: string): string;
  createTrip(userId: string, c: TripConditions): Promise<{ tripId: string; gauge: Gauge } | null>;
  readGauge(tripId: string, userId: string): Promise<Gauge | null>;
  chargeGauge(tripId: string, userId: string, krw: number): Promise<Gauge | null>;
  /** 입력 오류 구분(에이전트 쪽 에러 클래스). 테스트는 가짜로 */
  isInputError(e: unknown): PlanErrorCode | null;
};

/** HTTP 오류로 끝나는 차례(상태를 바꾸지 않음). 일정 단계 실패는 이게 아니라 kind: failed */
export class TurnError extends Error {
  constructor(
    public code: 'bad_request' | 'not_found' | 'ai_not_configured' | 'ai_failed',
    public cause?: unknown,
  ) {
    super(code);
  }
}

/** 차례 결과 + 기록용 실패(AI 실패면 ai_calls에 실패 한 줄) */
export type TurnOutcome = { response: TurnResponse; failure: unknown | null };

/** AI 실패를 1번만 다시 부를 때 남아 있어야 하는 시간 */
export const RETRY_MIN_MS = 30_000;

/** AI 실패면 1번만 다시(시간이 넉넉할 때만). 입력 오류는 다시 부르지 않음 */
export async function attempt<T>(ctx: AgentContext, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (!isAiFailure(e) || ctx.remainingMs() < RETRY_MIN_MS) throw e;
    ctx.trace('retry', String(e instanceof Error ? e.message : e).slice(0, 200));
    return fn();
  }
}

export const isAiFailure = (e: unknown) => e instanceof AiCallError || e instanceof SkeletonShapeError;

export function initialState(): TripState {
  return { phase: 'collecting', conditions: emptyConditions(), asked: [], defaults: [], ready: false, skeleton: null, plan: null, tripId: null, gauge: null, videos: [] };
}

const PHASES: TripPhase[] = ['collecting', 'planning', 'planned'];
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const TRIP_ID = /^[0-9a-f-]{36}$/i;

/** 화면이 보낸 상태를 모양에 맞춤(모르는 칸은 버림). 날짜·시간은 쓸 때 조건에서 다시 계산 */
export function readTripState(value: unknown): TripState {
  if (!value || typeof value !== 'object') return initialState();
  const v = value as Record<string, unknown>;
  const plan = readPlan(v.plan);
  const phase = PHASES.includes(v.phase as TripPhase) ? (v.phase as TripPhase) : 'collecting';
  const gauge = v.gauge && typeof v.gauge === 'object' && Number.isFinite((v.gauge as Gauge).used) && Number.isFinite((v.gauge as Gauge).limit) ? { used: (v.gauge as Gauge).used, limit: (v.gauge as Gauge).limit } : null;
  return {
    phase: phase === 'planned' && !plan ? 'collecting' : phase,
    conditions: v.conditions && typeof v.conditions === 'object' ? ({ ...emptyConditions(), ...(v.conditions as Partial<TripConditions>) } as TripConditions) : emptyConditions(),
    asked: Array.isArray(v.asked) ? (v.asked.filter((x) => typeof x === 'string').slice(0, 10) as QuestionId[]) : [],
    defaults: Array.isArray(v.defaults) ? (v.defaults.filter((x) => typeof x === 'string').slice(0, 10) as DefaultField[]) : [],
    ready: v.ready === true,
    skeleton: readSkeleton(v.skeleton),
    plan,
    tripId: typeof v.tripId === 'string' && TRIP_ID.test(v.tripId) ? v.tripId : null,
    gauge,
    videos: Array.isArray(v.videos) ? v.videos.filter((x): x is string => typeof x === 'string' && VIDEO_ID.test(x)).slice(-MAX_USER_VIDEOS) : [],
  };
}

/** 화면이 보낸 요청을 모양에 맞춤 */
export function readTurnRequest(body: Record<string, unknown>): { state: TripState; rawPlan: unknown; message: string | null; answers: ChipAnswers | null; lastQuestion: string | null; continue: boolean; confirm: { message: string; scope: ReviseScope } | null } {
  const message = typeof body.message === 'string' && body.message.trim() ? body.message.trim().slice(0, 1000) : null;
  const confirm = body.confirm && typeof body.confirm === 'object' ? (body.confirm as Record<string, unknown>) : null;
  const scope = confirm ? readReviseScope(confirm.scope) : null;
  const state = readTripState(body.state);
  return {
    state,
    // 일정이 안 바뀐 차례엔 화면이 보낸 일정을 그대로 돌려줌(readPlan은 검증·예산을 비워서, 다시 계산하는 수정 때만 씀)
    rawPlan: state.plan ? (body.state as Record<string, unknown>).plan : null,
    message,
    answers: body.answers && typeof body.answers === 'object' ? (body.answers as ChipAnswers) : null,
    lastQuestion: typeof body.lastQuestion === 'string' ? body.lastQuestion.slice(0, 300) : null,
    continue: body.continue === true,
    confirm: confirm && scope && typeof confirm.message === 'string' && confirm.message.trim() ? { message: confirm.message.trim().slice(0, 1000), scope } : null,
  };
}

type Ask = ReturnType<typeof readTurnRequest>;

function respond(kind: TurnKind, stage: TurnStage, state: TripState, x: Partial<Omit<TurnResponse, 'kind' | 'stage' | 'state'>> = {}): TurnResponse {
  return { kind, stage, state, reply: '', question: null, continue: false, changed: [], charged: 0, video: null, ...x };
}

const sameDates = (days: Array<{ date: string }>, c: TripConditions) => {
  const frames = dayFrames(c);
  return frames.length > 0 && days.length === frames.length && days.every((d, i) => d.date === frames[i].date);
};

/** 뼈대의 날짜·시간을 조건에서 다시 계산한 값으로(화면이 보낸 값은 안 믿음) */
const withFrames = (sk: TripSkeleton, c: TripConditions): TripSkeleton => {
  const frames = dayFrames(c);
  return { ...sk, days: sk.days.map((d, i) => ({ ...d, ...frames[i] })) };
};

/** 한 차례. ctx는 API가 startTurn으로 열고 끝나면 logSpent(ctx, failure) */
export async function runTripTurn(ask: Ask, ctx: AgentContext, deps: TurnDeps): Promise<TurnOutcome> {
  const out = await step(ask, ctx, deps);
  if (ask.state.plan && out.response.state.plan === ask.state.plan) out.response.state = { ...out.response.state, plan: ask.rawPlan as TripPlan };
  return out;
}

async function step(ask: Ask, ctx: AgentContext, deps: TurnDeps): Promise<TurnOutcome> {
  const s = ask.state;
  if (ask.confirm) {
    if (s.phase !== 'planned' || !s.plan) throw new TurnError('bad_request');
    return revise(s, s.conditions, ask.confirm.message, ctx, deps, { scope: ask.confirm.scope });
  }
  if (ask.continue) {
    if (s.phase !== 'planning' || !s.ready) throw new TurnError('bad_request');
    return continuePlanning(s, ctx, deps);
  }
  if (!ask.message && !(ask.answers && Object.keys(ask.answers).length)) throw new TurnError('bad_request');

  // 일정이 있으면 유튜브 링크는 조건 이해를 건너뛰고 바로 영상 반영 수정
  const links = ask.message ? youtubeIdsIn(ask.message) : [];
  if (links.length && s.phase === 'planned' && s.plan) return revise(s, s.conditions, ask.message!, ctx, deps, { video: true });
  const videos = links.length ? [...new Set([...s.videos, ...links])].slice(-MAX_USER_VIDEOS) : s.videos;
  const text = ask.message && links.length ? withoutYoutubeLinks(ask.message) : ask.message;

  // 대화(글이면 길잡이가 조건 조각을 뽑음)
  ctx.ai = deps.ai.chat();
  ctx.purpose = 'conditions';
  if (text && !ctx.ai.ready) throw new TurnError('ai_not_configured');
  let turn: TurnResult;
  try {
    turn = await attempt(ctx, () => deps.concierge({ conditions: s.conditions, asked: s.asked, message: text, answers: ask.answers, lastQuestion: ask.lastQuestion }, ctx));
  } catch (e) {
    if (isAiFailure(e)) throw new TurnError('ai_failed', e);
    throw e;
  }
  const next: TripState = { ...s, ...turn.state, videos };

  // 일정이 있고 틀이 그대로면 고칠 날만(관심사·꼭 갈 곳이 바뀌었거나 조건과 상관없는 말이어도 수정 단계가 고칠지·답만 할지 정함)
  if (next.ready && text && s.phase === 'planned' && s.plan && !needsFullReplan(s.conditions, next.conditions)) {
    return revise(next, next.conditions, text, ctx, deps, {});
  }
  // 조건이 다 모였고 바뀌었으면 다시 묻지 않고 바로 짬(뼈대부터)
  const same = s.ready && JSON.stringify(s.conditions) === JSON.stringify(next.conditions);
  if (next.ready && !same) {
    return { response: respond('progress', 'conditions', { ...next, phase: 'planning', skeleton: null }, { reply: turn.reply, continue: true }), failure: null };
  }
  return { response: respond(turn.question ? 'question' : 'reply', 'conditions', next, { reply: turn.reply, question: turn.question }), failure: null };
}

/** planning 한 단계: 뼈대가 없으면 지역 설계, 있으면 일정 */
async function continuePlanning(s: TripState, ctx: AgentContext, deps: TurnDeps): Promise<TurnOutcome> {
  const c = s.conditions;
  if (!c.destination || !dayFrames(c).length) return failed(s, 'skeleton', 'missing_conditions', null);

  if (!s.skeleton || !sameDates(s.skeleton.days, c)) {
    ctx.ai = deps.ai.chat();
    ctx.purpose = 'skeleton';
    if (!ctx.ai.ready) return failed({ ...s, skeleton: null }, 'skeleton', 'ai_not_configured', null);
    try {
      const r = await attempt(ctx, () => deps.area({ conditions: c }, ctx));
      return { response: respond('progress', 'skeleton', { ...s, skeleton: r.skeleton }, { reply: r.reply, continue: true }), failure: null };
    } catch (e) {
      return failed({ ...s, skeleton: null }, 'skeleton', deps.isInputError(e) ?? 'ai_failed', e);
    }
  }

  ctx.ai = deps.ai.plan();
  ctx.purpose = 'plan';
  if (!ctx.ai.ready) return failed(s, 'plan', 'ai_not_configured', null);
  const skeleton = withFrames(s.skeleton, c);
  try {
    const video = s.videos.length ? await deps.userVideos(s.videos, c, { userId: ctx.userId, tripId: null }) : null;
    const r = await attempt(ctx, () => deps.plan({ conditions: c, skeleton, extra: video?.candidates }, ctx));
    const trip = ctx.userId ? await deps.createTrip(ctx.userId, c) : null;
    ctx.tripId = trip?.tripId ?? null;
    const state: TripState = { ...s, phase: 'planned', skeleton, plan: r.plan, tripId: trip?.tripId ?? null, gauge: trip?.gauge ?? null };
    return { response: respond('plan', 'plan', state, { reply: r.reply, video: video ? deps.videoSummary(video, r.plan) : null }), failure: null };
  } catch (e) {
    return failed(s, 'plan', deps.isInputError(e) ?? 'ai_failed', e);
  }
}

function failed(state: TripState, stage: TurnStage, error: PlanErrorCode, e: unknown): TurnOutcome {
  if (e && !isAiFailure(e)) console.error(`[agent/turn] ${stage}`, e);
  return { response: respond('failed', stage, state, { error }), failure: isAiFailure(e) ? e : null };
}

/**
 * 고칠 날만 다시 짜기(지금 일정 + 새 후보에서만, 지어낸 장소 0). 실제로 바뀌면 쓴 원가만큼 게이지를 줄임(0이어도 막지 않음, 결제 6.x).
 * 여러 날(CONFIRM_DAYS 이상)이면 먼저 confirm. 실패하면 일정을 그대로 두고 failed.
 */
async function revise(s: TripState, conditions: TripConditions, message: string, ctx: AgentContext, deps: TurnDeps, opts: { scope?: ReviseScope; video?: boolean }): Promise<TurnOutcome> {
  const plan = s.plan!;
  const base: TripState = { ...s, conditions };
  if (!conditions.destination || !s.skeleton || !sameDates(s.skeleton.days, conditions) || !sameDates(plan.days, conditions)) return failed(base, 'revise', 'missing_conditions', null);
  const skeleton = withFrames(s.skeleton, conditions);
  const domestic = conditions.destination.isDomestic;

  // 게이지: 본인 여행이어야 함. DB 오류면 게이지 없이 진행(수정 자체는 막지 않음)
  let gauge: Gauge | null = null;
  if (ctx.userId && s.tripId) {
    try {
      gauge = await deps.readGauge(s.tripId, ctx.userId);
      if (!gauge) throw new TurnError('not_found');
    } catch (e) {
      if (e instanceof TurnError) throw e;
      console.error('[agent/turn] 게이지 읽기 실패', e);
    }
  }
  ctx.tripId = s.tripId;
  ctx.ai = deps.ai.plan();
  ctx.purpose = 'edit';
  if (!ctx.ai.ready) return failed(base, 'revise', 'ai_not_configured', null);

  try {
    const videoIds = youtubeIdsIn(message);
    const video = videoIds.length ? await deps.userVideos(videoIds, conditions, { userId: ctx.userId, tripId: s.tripId }) : null;
    if (video && !video.candidates.length) {
      return { response: respond('reply', 'revise', { ...base, gauge: gauge ?? s.gauge }, { reply: deps.videoFailText(video, conditions.destination.city), video: deps.videoSummary(video, null) }), failure: null };
    }
    const said = video ? withoutYoutubeLinks(message).replace(/^\(영상\)$/, '') || '이 영상 속 장소를 일정에 넣어 줘' : message;
    const r = await attempt(ctx, () => deps.revise({ conditions, skeleton, plan, message: said, scope: opts.scope, confirmDays: CONFIRM_DAYS, video: video?.candidates }, ctx));
    const summary = video ? deps.videoSummary(video, r.action === 'edit' ? r.plan : null) : null;

    if (r.action === 'confirm' && r.scope) {
      const krw = estimateEditKrw(r.scope.days.length, domestic);
      const percent = gaugePercent(krw, gauge?.limit ?? gaugeLimit('free', domestic));
      const days = r.scope.days.map((d) => d.day).sort((a, b) => a - b);
      const reply = `${days.join('·')}일차를 다시 짜야 해요. 수정 게이지를 약 ${percent}% 써요. 진행할까요?`;
      return { response: respond('confirm', 'revise', { ...base, gauge: gauge ?? s.gauge }, { reply, scope: r.scope, estimate: { krw, percent }, video: summary }), failure: null };
    }
    if (r.action !== 'edit' || !r.changed.length) {
      return { response: respond('reply', 'revise', { ...base, gauge: gauge ?? s.gauge }, { reply: r.reply, video: summary }), failure: null };
    }

    // 실제로 바뀐 게 있을 때만 쓴 원가만큼 줄임
    const charged = editCostKrw({
      usage: r.usage,
      googleSearches: r.plan.stats.calls.google,
      routes: r.plan.stats.calls.routes,
      domestic,
      video: video ? { geminiInputTokens: video.cost.geminiInputTokens, geminiOutputTokens: video.cost.geminiOutputTokens, googleSearches: video.cost.googleSearches } : null,
    });
    if (gauge && ctx.userId && s.tripId) {
      try {
        gauge = (await deps.chargeGauge(s.tripId, ctx.userId, charged)) ?? gauge;
      } catch (e) {
        console.error('[agent/turn] 게이지 차감 실패', e);
      }
    }
    const state: TripState = { ...base, phase: 'planned', skeleton: r.skeleton, plan: r.plan, gauge: gauge ?? s.gauge };
    return { response: respond('edit', 'revise', state, { reply: r.reply, changed: r.changed, charged: gauge ? charged : 0, video: summary }), failure: null };
  } catch (e) {
    if (e instanceof TurnError) throw e;
    return failed(base, 'revise', deps.isInputError(e) ?? 'ai_failed', e);
  }
}
