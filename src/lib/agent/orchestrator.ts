import { CONFIRM_DAYS, editCostKrw, estimateEditKrw, gaugeLimit, gaugePercent, type Gauge } from '@/lib/billing/gauge';
import type { TripPhase, TripState, TurnKind, TurnResponse, TurnStage, PlanErrorCode, VideoSummary } from '@/lib/types';
import { tripBooking } from '@/lib/booking/links';
import type { ChatAi } from './ai';
import type { ConciergeInput, PlanTripInput, ReviseTripInput } from './agents';
import { emptyConditions, type DefaultField, type TripConditions } from './conditions';
import type { AgentContext } from './harness';
import { AiCallError } from './llm';
import { needsFullReplan, readPlan, readReviseScope, type ReviseScope, type TripPlan } from './plan';
import type { PlanResult } from './plan-ai';
import type { ReviseResult } from './plan-revise';
import { editQuestion, type ChipAnswers, type QuestionId, type TurnResult } from './questions';
import type { RouteInput, RouteResult } from './router';
import { dayFrames, readSkeleton, SkeletonShapeError, type TripSkeleton } from './skeleton';
import type { SkeletonResult } from './skeleton-ai';
import type { UserVideoResult } from './user-video';
import { MAX_USER_VIDEOS, withoutYoutubeLinks, youtubeIdsIn } from './youtube-link';

/**
 * 서버 오케스트레이터 (WBS 3.9 하네스 2/4, 설계 docs/service/dev/harness.md "오케스트레이터의 한 차례").
 * 화면이 보낸 상태(TripState)와 말·칩 답 하나를 보고 다음에 부를 에이전트를 코드로 정합니다(AI가 순서를 고르지 않음).
 *  - 말·칩 답(일정 전): 대화(concierge, 글이면 조건 이해) → 조건이 다 모이면 planning으로 넘기고 continue
 *  - 말(일정 뒤): 길잡이(route) AI 1번이 의도·조건 조각·고칠 날을 가름(3.10) → 틀(날짜·인원 등)이 바뀌면 처음부터 planning,
 *    값 없이 바꾸고 싶다는 말이면 그 항목 칩, 수정이면 범위 호출 없이 고칠 날만(여러 날이면 먼저 confirm), 질문이면 답만
 *    일정이 있을 때 유튜브 링크는 조건 이해 없이 바로 수정
 *  - continue(planning): 뼈대가 없거나 날짜가 안 맞으면 지역 설계 한 단계, 있으면 일정(장소 수집 → 작성 → 검수 → 예산)
 *    실패해도 그 단계까지의 상태(뼈대)를 남겨 다음 continue가 멈춘 단계부터 이어 감
 *  - confirm: 여러 날 수정 확인을 받은 범위로 바로 수정
 * 한 차례에 한 단계만 돌아서 화면이 단계마다 진행을 보여 줄 수 있고(단계 안의 에이전트 진행은 스트리밍 이벤트, turn-stream.ts), 요청 하나가 짧게 끝납니다.
 * 에이전트·DB는 deps로 받아 네트워크 없이 테스트합니다(orchestrator.test.ts). 실제 연결은 turn-deps.ts.
 */

export type TurnDeps = {
  ai: { chat(): ChatAi; plan(): ChatAi };
  concierge(input: ConciergeInput, ctx: AgentContext): Promise<TurnResult>;
  /** 길잡이(일정 뒤 말 하나를 가름, AI 1번) */
  route(input: RouteInput, ctx: AgentContext): Promise<RouteResult>;
  /** 조건(예산 등)만 바뀌었을 때 지금 일정으로 예산을 다시 셈(AI 없음) */
  rebudget(c: TripConditions, plan: TripPlan, skeleton: TripSkeleton | null): Promise<TripPlan['budget']>;
  area(input: { conditions: TripConditions }, ctx: AgentContext): Promise<SkeletonResult>;
  plan(input: PlanTripInput, ctx: AgentContext): Promise<PlanResult>;
  revise(input: ReviseTripInput, ctx: AgentContext): Promise<ReviseResult>;
  userVideos(videoIds: string[], c: TripConditions, who: { userId: string | null; tripId: string | null }): Promise<UserVideoResult>;
  /** 수집 안 된 여행지면 유튜브를 즉석 검색해 영상을 읽어 둠(4.6c). 오래 걸리면(검색·읽기) ran: true로 따로 한 차례 */
  instant(c: TripConditions, who: { userId: string | null }, ctx: AgentContext): Promise<{ videoIds: string[]; ran: boolean }>;
  videoSummary(r: UserVideoResult, plan: TripPlan | null): VideoSummary;
  videoFailText(r: UserVideoResult, city: string): string;
  /** 새 대화 첫 차례에 여행 행을 바로 만듦(draft, 사이드바에 곧바로 보임). 실패하면 null */
  startTrip(userId: string, c: TripConditions): Promise<string | null>;
  /** 일정이 처음 나왔을 때: 그 행(없으면 새 행)을 ready로, 무료 게이지를 채움 */
  createTrip(userId: string, c: TripConditions, tripId: string | null): Promise<{ tripId: string; gauge: Gauge } | null>;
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
  return { phase: 'collecting', conditions: emptyConditions(), asked: [], defaults: [], ready: false, skeleton: null, plan: null, tripId: null, gauge: null, videos: [], instant: null };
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
    instant: readInstant(v.instant),
  };
}

function readInstant(value: unknown): TripState['instant'] {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.city !== 'string' || !v.city.trim()) return null;
  const ids = Array.isArray(v.videoIds) ? v.videoIds.filter((x): x is string => typeof x === 'string' && VIDEO_ID.test(x)).slice(0, 5) : [];
  return { city: v.city.slice(0, 50), videoIds: ids };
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
  // 예약 링크(4.5)는 조건·숙소 지역에서 바로 만들 수 있어 차례마다 다시 만듦(화면이 보낸 링크는 쓰지 않음)
  const st = out.response.state;
  if (st.plan) out.response.state = { ...st, plan: { ...st.plan, booking: tripBooking(st.conditions, st.plan.lodging?.area ?? null) } };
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

  // 일정 뒤의 글은 길잡이가 가름
  if (text && s.phase === 'planned' && s.plan) return routePlanned(s, text, ask, ctx, deps);

  // 대화(글이면 조건 이해가 조건 조각을 뽑음)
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
  // 로그인한 사람의 새 대화: 첫 차례에 여행 행을 만들어 사이드바에 바로 보이게(조건 이해가 성공한 뒤라 빈 행이 남지 않음)
  if (ctx.userId && !next.tripId) next.tripId = await deps.startTrip(ctx.userId, next.conditions);
  // 조건이 다 모였고 바뀌었으면 다시 묻지 않고 바로 짬(뼈대부터)
  const same = s.ready && JSON.stringify(s.conditions) === JSON.stringify(next.conditions);
  if (next.ready && !same) {
    return { response: respond('progress', 'conditions', { ...next, phase: 'planning', skeleton: null }, { reply: turn.reply, continue: true }), failure: null };
  }
  return { response: respond(turn.question ? 'question' : 'reply', 'conditions', next, { reply: turn.reply, question: turn.question }), failure: null };
}

/**
 * 일정 뒤의 말 하나(3.10). 길잡이 AI 1번 → 코드가 갈래를 정함:
 * 틀이 바뀜 → 처음부터 planning · 값 없이 바꾸고 싶음 → 그 항목 칩 · 수정 → 고칠 날만(여러 날이면 confirm, 범위 호출 없음)
 * · 예산 등 틀 밖 조건만 바뀜 → 예산만 다시 셈 · 그 밖 → 답만
 */
async function routePlanned(s: TripState, text: string, ask: Ask, ctx: AgentContext, deps: TurnDeps): Promise<TurnOutcome> {
  const plan = s.plan!;
  ctx.ai = deps.ai.chat();
  ctx.purpose = 'router';
  if (!ctx.ai.ready) throw new TurnError('ai_not_configured');
  let route: RouteResult;
  let turn: TurnResult;
  try {
    route = await attempt(ctx, () => deps.route({ message: text, conditions: s.conditions, plan, skeleton: s.skeleton, lastQuestion: ask.lastQuestion }, ctx));
    // 조건 조각은 길잡이가 이미 뽑았으므로 대화 에이전트는 AI 없이 합치기·날짜 보정만
    turn = await deps.concierge({ conditions: s.conditions, asked: s.asked, message: text, lastQuestion: ask.lastQuestion, patch: route.patch }, ctx);
  } catch (e) {
    if (isAiFailure(e)) throw new TurnError('ai_failed', e);
    throw e;
  }
  const next: TripState = { ...s, ...turn.state, phase: 'planned' };
  ctx.trace('router', { intent: route.intent, ask: route.ask, days: route.scope?.days.map((d) => d.day) ?? [] });

  // 틀이 바뀌면 처음부터 다시 짬(뼈대부터). 조건이 모자라게 됐으면(목적지를 지움 등) 묻기부터
  if (needsFullReplan(s.conditions, next.conditions)) {
    if (!next.ready) return { response: respond(turn.question ? 'question' : 'reply', 'conditions', { ...next, phase: 'collecting' }, { reply: turn.reply, question: turn.question }), failure: null };
    return { response: respond('progress', 'conditions', { ...next, phase: 'planning', skeleton: null }, { reply: turn.reply, continue: true }), failure: null };
  }
  // "날짜 바꿀래"처럼 값이 없으면 그 항목을 칩으로 다시 물음
  if (route.ask && route.intent !== 'edit') {
    const q = editQuestion(route.ask, next.conditions);
    return { response: respond('question', 'conditions', next, { reply: q.text, question: q }), failure: null };
  }
  if (route.intent === 'edit' && route.scope) {
    const editable = new Set((s.skeleton?.days ?? plan.days).filter((d) => d.kind !== 'travel').map((d) => d.day));
    const days = route.scope.days.filter((d) => editable.has(d.day));
    if (!days.length) return { response: respond('reply', 'revise', next, { reply: '고칠 날을 찾지 못했어요. 며칠째 무엇을 바꿀지 알려 주세요.' }), failure: null };
    const scope: ReviseScope = { days, searches: route.scope.searches };
    if (days.length >= CONFIRM_DAYS) return confirmEdit(next, scope, ctx, deps, route.reply);
    return revise(next, next.conditions, text, ctx, deps, { scope, routed: true });
  }
  // 예산처럼 일정은 그대로 두는 조건만 바뀌었으면 예산만 다시 셈(AI 없음)
  const changed = JSON.stringify(s.conditions) !== JSON.stringify(next.conditions);
  if (changed && JSON.stringify(s.conditions.budget) !== JSON.stringify(next.conditions.budget)) {
    try {
      const budget = await deps.rebudget(next.conditions, plan, s.skeleton);
      const raw = (ask.rawPlan as TripPlan | null) ?? plan;
      return { response: respond('reply', 'conditions', { ...next, plan: { ...raw, budget } }, { reply: route.reply || '예산을 바꿔 다시 셌어요.' }), failure: null };
    } catch (e) {
      console.error('[agent/turn] 예산 다시 세기 실패', e);
    }
  }
  return { response: respond('reply', 'revise', next, { reply: route.reply || '지금 일정은 그대로 둘게요.' }), failure: null };
}

/** 여러 날 수정 전 확인: 대략 쓸 게이지(원·%)를 보여 주고, 진행하면 confirm으로 같은 범위를 보냄 */
async function confirmEdit(s: TripState, scope: ReviseScope, ctx: AgentContext, deps: TurnDeps, routerReply: string): Promise<TurnOutcome> {
  const domestic = Boolean(s.conditions.destination?.isDomestic);
  let gauge: Gauge | null = s.gauge;
  if (ctx.userId && s.tripId) {
    try {
      gauge = (await deps.readGauge(s.tripId, ctx.userId)) ?? gauge;
    } catch (e) {
      console.error('[agent/turn] 게이지 읽기 실패', e);
    }
  }
  const krw = estimateEditKrw(scope.days.length, domestic);
  const percent = gaugePercent(krw, gauge?.limit ?? gaugeLimit('free', domestic));
  const days = scope.days.map((d) => d.day).sort((a, b) => a - b);
  const reply = `${days.join('·')}일차를 다시 짜야 해요. 수정 게이지를 약 ${percent}% 써요. 진행할까요?`;
  ctx.trace('confirm', { days, routerReply });
  return { response: respond('confirm', 'revise', { ...s, gauge }, { reply, scope, estimate: { krw, percent } }), failure: null };
}

/** planning 한 단계: 뼈대가 없으면 지역 설계, 있으면 일정 */
async function continuePlanning(state: TripState, ctx: AgentContext, deps: TurnDeps): Promise<TurnOutcome> {
  let s = state;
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

  // AI가 없으면 검색 할당량을 쓰기 전에 멈춤
  ctx.ai = deps.ai.plan();
  ctx.purpose = 'plan';
  if (!ctx.ai.ready) return failed(s, 'plan', 'ai_not_configured', null);
  const sk = s.skeleton;

  // 수집 안 된 여행지: 일정 전에 유튜브를 즉석 검색해 영상을 읽어 둠(4.6c). 검색·읽기를 했으면 일정은 다음 차례(90초를 따로 씀).
  // 실패해도 일정은 지금처럼(영상 없이) 짬
  const city = c.destination.city;
  if (s.instant?.city !== city) {
    const r = await traced(ctx, 'youtube', () => deps.instant(c, { userId: ctx.userId }, ctx)).catch((e) => {
      console.warn('[agent/turn] 즉석 유튜브 검색 실패, 영상 없이 짬', String(e));
      return { videoIds: [], ran: false };
    });
    s = { ...s, instant: { city, videoIds: r.videoIds } };
    if (r.ran) return { response: respond('progress', 'youtube', s, { continue: true }), failure: null };
  }

  const skeleton = withFrames(sk, c);
  try {
    // 즉석 검색 영상 속 장소는 youtube 단계에서 장소 연결까지 해 둬서 장소 수집(scout)의 유튜브 DB 후보로 들어감
    const video = s.videos.length ? await traced(ctx, 'video', () => deps.userVideos(s.videos, c, { userId: ctx.userId, tripId: null })) : null;
    const r = await attempt(ctx, () => deps.plan({ conditions: c, skeleton, extra: video?.candidates }, ctx));
    const trip = ctx.userId ? await deps.createTrip(ctx.userId, c, s.tripId) : null;
    ctx.tripId = trip?.tripId ?? s.tripId;
    const state: TripState = { ...s, phase: 'planned', skeleton, plan: r.plan, tripId: trip?.tripId ?? s.tripId, gauge: trip?.gauge ?? s.gauge };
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
async function revise(s: TripState, conditions: TripConditions, message: string, ctx: AgentContext, deps: TurnDeps, opts: { scope?: ReviseScope; video?: boolean; /** 길잡이가 범위를 정함: 그 원가도 게이지에서 줄임 */ routed?: boolean }): Promise<TurnOutcome> {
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
    const video = videoIds.length ? await traced(ctx, 'video', () => deps.userVideos(videoIds, conditions, { userId: ctx.userId, tripId: s.tripId })) : null;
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
      // 길잡이가 범위를 정했으면 그 호출도 이번 수정 원가(예전 범위 호출과 같은 자리)
      usage: opts.routed ? [...ctx.spent('router'), ...r.usage] : r.usage,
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

/** 에이전트가 아닌 단계(영상 읽기)도 진행 이벤트로 보이게 시작·끝을 trace에 남김 */
async function traced<T>(ctx: AgentContext, step: string, fn: () => Promise<T>): Promise<T> {
  ctx.trace(`${step}:start`);
  try {
    const out = await fn();
    ctx.trace(`${step}:done`);
    return out;
  } catch (e) {
    ctx.trace(`${step}:failed`, String(e instanceof Error ? e.message : e).slice(0, 200));
    throw e;
  }
}
