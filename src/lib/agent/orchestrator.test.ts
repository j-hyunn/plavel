/**
 * 서버 오케스트레이터 테스트 (WBS 3.9). 에이전트·DB를 가짜로 바꿔 네트워크 없이 단계 순서와 실패 처리만 봅니다.
 * 실제 AI 확인은 npm run check:plan. 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TripState } from '@/lib/types';
import type { ChatAi } from './ai';
import type { TripConditions } from './conditions';
import { createAgentContext, type AgentContext } from './harness';
import { AiCallError } from './llm';
import { initialState, readTripState, readTurnRequest, RETRY_MIN_MS, runTripTurn, TurnError, type TurnDeps } from './orchestrator';
import type { PlanDay, TripPlan } from './plan';
import type { ReviseResult } from './plan-revise';
import { playScenario, SCENARIO_TODAY, SCENARIOS } from './scenarios';
import { dayFrames, type TripSkeleton } from './skeleton';

const chat: ChatAi = { provider: 'claude', model: 'chat', apiKey: '', ready: true };
const planModel: ChatAi = { provider: 'claude', model: 'plan', apiKey: '', ready: true };
const usage = (model: string) => ({ model, inputTokens: 10, outputTokens: 5, durationMs: 1 });
const TRIP = '00000000-0000-4000-8000-000000000001';

async function conditionsOf(id: string): Promise<TripConditions> {
  const s = SCENARIOS.find((x) => x.id === id)!;
  const { result } = await playScenario(s, async () => s.ideal, SCENARIO_TODAY);
  return result.state.conditions;
}

const skeletonOf = (c: TripConditions): TripSkeleton => ({
  days: dayFrames(c).map((f) => ({ ...f, areas: ['해운대'], mustVisit: [], theme: '바다' })),
  lodging: null,
  unassigned: [],
});

const planOf = (c: TripConditions, tag = 'a'): TripPlan => ({
  days: dayFrames(c).map(
    (f): PlanDay => ({
      day: f.day,
      date: f.date,
      weekday: f.weekday,
      kind: f.kind,
      areas: ['해운대'],
      theme: '',
      items: [
        {
          place: { provider: 'kakao', providerPlaceId: `${tag}${f.day}`, name: `장소${f.day}`, category: '관광지', location: { lat: 35.1, lng: 129.1 }, isDomestic: true },
          start: '10:00',
          end: '11:00',
          why: '',
          hours: 'open',
          hoursChecked: true,
          mustVisit: null,
          youtube: null,
          legToNext: null,
        } as unknown as PlanDay['items'][number],
      ],
    }) as PlanDay,
  ),
  lodging: null,
  missingMustVisit: [],
  checks: { found: 0, rewritten: [], removed: [], trimmed: [], rejected: null, issues: [] },
  budget: null,
  stats: { candidates: 1, youtubeCandidates: 0, droppedUnknown: 0, droppedDuplicate: 0, droppedOvertime: 0, calls: { kakao: 0, google: 0, tourApi: 0, routes: 0 }, ms: { candidates: 0, ai: 0, routes: 0, check: 0, total: 0 } },
});

type Calls = Record<'concierge' | 'route' | 'area' | 'plan' | 'revise' | 'userVideos' | 'instant' | 'startTrip' | 'createTrip' | 'chargeGauge' | 'rebudget', number>;

function fakeDeps(c: TripConditions, over: Partial<TurnDeps> = {}) {
  const calls: Calls = { concierge: 0, route: 0, area: 0, plan: 0, revise: 0, userVideos: 0, instant: 0, startTrip: 0, createTrip: 0, chargeGauge: 0, rebudget: 0 };
  const deps: TurnDeps = {
    ai: { chat: () => chat, plan: () => planModel },
    async concierge(input, ctx) {
      calls.concierge++;
      if (input.message && !input.patch) ctx.spend(usage(ctx.ai.model), { agent: 'router' });
      return { state: { conditions: c, asked: [], defaults: [], ready: true }, reply: '정리했어요', question: null };
    },
    async route(_input, ctx) {
      calls.route++;
      ctx.spend(usage(ctx.ai.model), { agent: 'router', purpose: 'router' });
      return { intent: 'edit', patch: {}, scope: { days: [{ day: 2, areas: ['광안리'], theme: '' }], searches: [] }, ask: null, reply: '바꿔 볼게요', usage: usage('chat') };
    },
    async rebudget() {
      calls.rebudget++;
      return { totalKrw: 999 } as unknown as TripPlan['budget'];
    },
    async area(input, ctx) {
      calls.area++;
      ctx.spend(usage(ctx.ai.model), { agent: 'area' });
      return { skeleton: skeletonOf(input.conditions), reply: '묶었어요', changed: [], usage: usage(ctx.ai.model) };
    },
    async plan(input, ctx) {
      calls.plan++;
      ctx.spend(usage(ctx.ai.model), { agent: 'day' });
      return { plan: planOf(input.conditions), reply: '짰어요', usage: ctx.spent() };
    },
    async revise(input, ctx): Promise<ReviseResult> {
      calls.revise++;
      ctx.spend(usage(ctx.ai.model), { purpose: 'edit' });
      return { action: 'edit', plan: planOf(input.conditions, 'b'), skeleton: input.skeleton, reply: '고쳤어요', changed: [2], usage: [{ ...usage(ctx.ai.model), inputTokens: 20_000, outputTokens: 3_000 }] };
    },
    async userVideos(ids) {
      calls.userVideos++;
      return { videoIds: ids, candidates: [], extracted: 0, matched: 0, otherCity: null, error: null, cost: { geminiInputTokens: 0, geminiOutputTokens: 0, googleSearches: 0, kakaoSearches: 0 } };
    },
    // 기본: 수집 도시라 즉석 검색 없이 지나감
    async instant() {
      calls.instant++;
      return { videoIds: [], ran: false };
    },
    videoSummary: (r) => ({ videoIds: r.videoIds, extracted: r.extracted, matched: r.matched, used: 0, otherCity: null, error: null }),
    videoFailText: () => '영상 속 장소를 못 찾았어요',
    async startTrip() {
      calls.startTrip++;
      return TRIP;
    },
    async createTrip(_u, _c, tripId) {
      calls.createTrip++;
      return { tripId: tripId ?? TRIP, gauge: { used: 0, limit: 300 } };
    },
    async readGauge() {
      return { used: 0, limit: 300 };
    },
    async chargeGauge(_t, _u, krw) {
      calls.chargeGauge++;
      return { used: krw, limit: 300 };
    },
    isInputError: () => null,
    ...over,
  };
  return { deps, calls };
}

const ctxOf = (userId: string | null = 'user-1', now?: () => number): AgentContext => createAgentContext({ ai: chat, userId, purpose: 'conditions', now });
const ask = (body: Record<string, unknown>) => readTurnRequest(body);

describe('오케스트레이터 순서 (3.9)', () => {
  it('말 → 조건이 다 모이면 planning으로 넘기고 이어서 부르게 함(뼈대는 아직)', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c);
    const ctx = ctxOf();
    const { response: r } = await runTripTurn(ask({ message: '부산 1박 2일' }), ctx, deps);
    assert.equal(r.kind, 'progress');
    assert.equal(r.continue, true);
    assert.equal(r.state.phase, 'planning');
    assert.equal(r.state.skeleton, null);
    assert.deepEqual([calls.concierge, calls.area, calls.plan], [1, 0, 0]);
    assert.deepEqual(ctx.ledger.map((s) => s.purpose), ['conditions']);
  });

  it('로그인한 사람의 새 대화는 첫 차례에 여행 행을 만들고(사이드바), 일정이 나오면 같은 행을 씀 (5.1)', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c);
    const first = (await runTripTurn(ask({ message: '부산 1박 2일' }), ctxOf(), deps)).response;
    assert.equal(first.state.tripId, TRIP);
    assert.equal(calls.startTrip, 1);
    // 이미 여행 ID가 있으면 다시 만들지 않음
    await runTripTurn(ask({ state: { ...first.state, phase: 'collecting', ready: false }, message: '부산 1박 2일' }), ctxOf(), deps);
    assert.equal(calls.startTrip, 1);
    let state = first.state;
    while (state.phase !== 'planned') state = (await runTripTurn(ask({ state, continue: true }), ctxOf(), deps)).response.state;
    assert.equal(state.tripId, TRIP);
    assert.equal(calls.createTrip, 1);
    // 로그인 안 했으면 만들지 않음
    const anon = (await runTripTurn(ask({ message: '부산 1박 2일' }), ctxOf(null), deps)).response;
    assert.equal(anon.state.tripId, null);
    assert.equal(calls.startTrip, 1);
  });

  it('continue: 뼈대 → 일정 순서, 일정이 나오면 여행 행을 만들고 planned', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c);
    let state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planning' };

    const ctx1 = ctxOf();
    const first = (await runTripTurn(ask({ state, continue: true }), ctx1, deps)).response;
    assert.equal(first.stage, 'skeleton');
    assert.equal(first.continue, true);
    assert.ok(first.state.skeleton);
    assert.deepEqual(ctx1.ledger.map((s) => [s.purpose, s.usage.model]), [['skeleton', 'chat']]);
    state = first.state;

    const ctx2 = ctxOf();
    const second = (await runTripTurn(ask({ state, continue: true }), ctx2, deps)).response;
    assert.equal(second.kind, 'plan');
    assert.equal(second.continue, false);
    assert.equal(second.state.phase, 'planned');
    assert.equal(second.state.tripId, TRIP);
    assert.equal(ctx2.tripId, TRIP);
    assert.deepEqual(ctx2.ledger.map((s) => [s.purpose, s.usage.model]), [['plan', 'plan']]);
    assert.deepEqual([calls.area, calls.plan, calls.createTrip], [1, 1, 1]);
  });

  it('뼈대 날짜가 조건과 다르면(화면이 옛 뼈대를 보냄) 뼈대부터 다시', async () => {
    const c = await conditionsOf('D1');
    const other = await conditionsOf('D2');
    const { deps, calls } = fakeDeps(c);
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planning', skeleton: skeletonOf(other) };
    const r = (await runTripTurn(ask({ state, continue: true }), ctxOf(), deps)).response;
    assert.equal(r.stage, 'skeleton');
    assert.deepEqual([calls.area, calls.plan], [1, 0]);
  });

  it('일정이 있고 틀이 그대로면 고칠 날만, 틀(인원)이 바뀌면 처음부터 planning', async () => {
    const c = await conditionsOf('D1');
    const planned: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planned', skeleton: skeletonOf(c), plan: planOf(c), tripId: TRIP, gauge: { used: 0, limit: 300 } };

    const same = fakeDeps(c);
    const ctx = ctxOf();
    const r = (await runTripTurn(ask({ state: planned, message: '둘째 날 저녁은 광안리로' }), ctx, same.deps)).response;
    assert.equal(r.kind, 'edit');
    assert.deepEqual(r.changed, [2]);
    assert.equal(r.state.plan?.days[0].items[0].place.providerPlaceId, 'b1');
    assert.equal(same.calls.chargeGauge, 1);
    assert.ok(r.charged > 0);
    assert.deepEqual(ctx.ledger.map((s) => s.purpose), ['router', 'edit'], '조건 이해·범위 호출 2번 대신 길잡이 1번');
    assert.deepEqual([same.calls.route, same.calls.revise], [1, 1]);

    const more = { ...c, travelers: (c.travelers ?? 2) + 1, adults: (c.adults ?? 2) + 1 };
    const changed = fakeDeps(more);
    const r2 = (await runTripTurn(ask({ state: planned, message: '한 명 더 가요' }), ctxOf(), changed.deps)).response;
    assert.equal(r2.kind, 'progress');
    assert.equal(r2.state.phase, 'planning');
    assert.equal(r2.state.skeleton, null);
    assert.ok(r2.state.plan, '다시 짜는 동안 앞 일정은 그대로 보임');
    assert.equal(changed.calls.revise, 0);
  });

  it('일정이 있을 때 유튜브 링크는 조건 이해 없이 바로 수정, 영상에서 못 찾으면 답만', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c);
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planned', skeleton: skeletonOf(c), plan: planOf(c) };
    const r = (await runTripTurn(ask({ state, message: 'https://youtu.be/abcdefghijk' }), ctxOf(null), deps)).response;
    assert.equal(r.kind, 'reply');
    assert.equal(r.reply, '영상 속 장소를 못 찾았어요');
    assert.deepEqual([calls.concierge, calls.userVideos, calls.revise], [0, 1, 0]);
  });

  it('일정 전 유튜브 링크는 기억해 두고 링크 뺀 말만 조건 이해로', async () => {
    const c = await conditionsOf('D1');
    let seen = '';
    const { deps } = fakeDeps(c, {
      async concierge(input) {
        seen = input.message ?? '';
        return { state: { conditions: c, asked: [], defaults: [], ready: false }, reply: '언제 가요?', question: null };
      },
    });
    const r = (await runTripTurn(ask({ message: '여기 가고 싶어 https://youtu.be/abcdefghijk' }), ctxOf(), deps)).response;
    assert.equal(seen, '여기 가고 싶어 (영상)');
    assert.deepEqual(r.state.videos, ['abcdefghijk']);
    assert.equal(r.kind, 'reply');
  });

  it('confirm: 확인받은 범위로 바로 수정', async () => {
    const c = await conditionsOf('D1');
    let scopeSeen: unknown = null;
    const { deps } = fakeDeps(c, {
      async revise(input, ctx) {
        scopeSeen = input.scope;
        ctx.spend(usage('plan'), { purpose: 'edit' });
        return { action: 'edit', plan: planOf(input.conditions, 'b'), skeleton: input.skeleton, reply: '고쳤어요', changed: [1, 2], usage: [usage('plan')] };
      },
    });
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planned', skeleton: skeletonOf(c), plan: planOf(c) };
    const scope = { days: [{ day: 1, areas: ['서면'], theme: '' }, { day: 2, areas: ['광안리'], theme: '' }], searches: [] };
    const r = (await runTripTurn(ask({ state, confirm: { message: '전부 맛집 위주로', scope } }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'edit');
    assert.deepEqual(scopeSeen, scope);
  });

  it('여러 날 수정이면 confirm과 대략 게이지', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c, {
      async route() {
        calls.route++;
        return { intent: 'edit', patch: {}, scope: { days: [{ day: 1, areas: [], theme: '' }, { day: 2, areas: [], theme: '' }], searches: ['맛집'] }, ask: null, reply: '', usage: usage('chat') };
      },
    });
    const withBudget = { ...planOf(c), budget: { totalKrw: 123_000 } as unknown as TripPlan['budget'] };
    withBudget.checks = { ...withBudget.checks, issues: [{ day: 1, kind: 'leg', message: '이동 김', candidateIds: [] }] as unknown as TripPlan['checks']['issues'] };
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planned', skeleton: skeletonOf(c), plan: withBudget };
    const r = (await runTripTurn(ask({ state, message: '전부 맛집 위주로' }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'confirm');
    assert.ok(r.estimate && r.estimate.percent > 0);
    assert.match(r.reply, /1·2일차/);
    assert.deepEqual(r.scope?.searches, ['맛집']);
    assert.equal(calls.revise, 0, '확인 전엔 다시 짜지 않음');
    assert.equal(r.state.plan?.budget, state.plan!.budget);
    const { booking, ...kept } = r.state.plan!;
    assert.deepEqual(kept, state.plan, '안 바뀐 일정은 보낸 그대로(검증·예산 포함)');
    // 예약 링크(4.5)는 조건에서 서버가 다시 만듦(화면이 보낸 링크는 안 씀)
    assert.ok(booking?.items.some((i) => i.kind === 'lodging'));
  });

  it('화면이 보낸 예약 링크는 버리고 조건으로 다시 만듦 (4.5)', async () => {
    const c = await conditionsOf('D1');
    const { deps } = fakeDeps(c, {
      async route() {
        return { intent: 'answer', patch: {}, scope: null, ask: null, reply: '열 시에 열어요.', usage: usage('chat') };
      },
    });
    const forged = { ...planOf(c), booking: { items: [{ kind: 'tour', title: 'x', meta: 'x', budgetKey: null, note: null, sites: [{ id: 'x', name: 'x', url: 'https://evil.example', prefilled: true }] }] } } as TripPlan;
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planned', skeleton: skeletonOf(c), plan: forged };
    const r = (await runTripTurn(ask({ state, message: '몇 시에 열어?' }), ctxOf(), deps)).response;
    const urls = r.state.plan!.booking!.items.flatMap((i) => i.sites.map((s) => s.url));
    assert.ok(urls.length > 1 && urls.every((u) => !u.includes('evil')));
  });
});

describe('길잡이: 일정 뒤 말 가르기 (3.10)', () => {
  const plannedOf = (c: TripConditions): TripState => ({ ...initialState(), conditions: c, ready: true, phase: 'planned', skeleton: skeletonOf(c), plan: planOf(c), tripId: null, gauge: null });
  const routeAs = (r: Partial<Awaited<ReturnType<TurnDeps['route']>>>): Partial<TurnDeps> => ({
    async route(_i, ctx) {
      ctx.spend(usage('chat'), { purpose: 'router' });
      return { intent: 'answer', patch: {}, scope: null, ask: null, reply: '', usage: usage('chat'), ...r };
    },
  });

  it('"날짜 바꿀래"(값 없음): 날짜 칩을 다시 물음, 일정은 그대로', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c, routeAs({ intent: 'conditions', ask: 'dates' }));
    const r = (await runTripTurn(ask({ state: plannedOf(c), message: '날짜 바꿀래' }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'question');
    assert.equal(r.question?.id, 'dates');
    assert.equal(r.state.phase, 'planned');
    assert.equal(calls.revise, 0);
  });

  it('"이거 몇 시에 열어?": 길잡이 답만, 추가 호출 없음', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c, routeAs({ intent: 'answer', reply: '10시에 열어요' }));
    const ctx = ctxOf();
    const r = (await runTripTurn(ask({ state: plannedOf(c), message: '이거 몇 시에 열어?' }), ctx, deps)).response;
    assert.equal(r.kind, 'reply');
    assert.equal(r.reply, '10시에 열어요');
    assert.deepEqual([calls.revise, calls.rebudget], [0, 0]);
    assert.deepEqual(ctx.ledger.map((x) => x.purpose), ['router']);
  });

  it('값 있는 날짜 변경("3월로 미룰래" 등 틀이 바뀜): 처음부터 planning', async () => {
    const c = await conditionsOf('D1');
    const moved = { ...c, startDate: '2027-03-06', endDate: '2027-03-07' };
    const { deps, calls } = fakeDeps(moved, routeAs({ intent: 'conditions', patch: { startDate: '2027-03-06' } }));
    const r = (await runTripTurn(ask({ state: plannedOf(c), message: '3월 6일로 미룰래' }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'progress');
    assert.equal(r.state.phase, 'planning');
    assert.equal(calls.revise, 0);
  });

  it('예산만 바뀜: 일정은 그대로 두고 예산만 다시 셈(AI 없음)', async () => {
    const c = await conditionsOf('D1');
    const cheaper = { ...c, budget: { perPerson: 200_000, scope: 'all' as const, none: false } };
    const { deps, calls } = fakeDeps(cheaper, routeAs({ intent: 'conditions', reply: '예산을 20만 원으로 바꿨어요' }));
    const r = (await runTripTurn(ask({ state: plannedOf(c), message: '예산 1인 20만 원으로' }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'reply');
    assert.equal(calls.rebudget, 1);
    assert.equal((r.state.plan?.budget as unknown as { totalKrw: number }).totalKrw, 999);
    assert.deepEqual(r.state.conditions.budget, cheaper.budget);
  });

  it('고칠 날이 이동만 하는 날뿐이면 다시 짜지 않고 되물음', async () => {
    const c = await conditionsOf('D1');
    const st = plannedOf(c);
    st.skeleton = { ...st.skeleton!, days: st.skeleton!.days.map((d) => ({ ...d, kind: 'travel' as const })) };
    const { deps, calls } = fakeDeps(c, routeAs({ intent: 'edit', scope: { days: [{ day: 1, areas: [], theme: '' }], searches: [] } }));
    const r = (await runTripTurn(ask({ state: st, message: '첫날 바꿔 줘' }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'reply');
    assert.match(r.reply, /고칠 날을 찾지 못했어요/);
    assert.equal(calls.revise, 0);
  });

  it('수정은 길잡이가 정한 범위로 바로(범위 호출 없음), 길잡이 원가도 게이지에서 줄임', async () => {
    const c = await conditionsOf('D1');
    let scopeSeen: unknown = null;
    let chargedKrw = 0;
    const { deps } = fakeDeps(c, {
      async revise(input, ctx) {
        scopeSeen = input.scope;
        ctx.spend(usage('plan'), { purpose: 'edit' });
        return { action: 'edit', plan: planOf(input.conditions, 'b'), skeleton: input.skeleton, reply: '고쳤어요', changed: [2], usage: [usage('plan')] };
      },
      async chargeGauge(_t, _u, krw) {
        chargedKrw = krw;
        return { used: krw, limit: 300 };
      },
    });
    const st = { ...plannedOf(c), tripId: TRIP, gauge: { used: 0, limit: 300 } };
    await runTripTurn(ask({ state: st, message: '둘째 날 광안리로' }), ctxOf(), deps);
    assert.deepEqual(scopeSeen, { days: [{ day: 2, areas: ['광안리'], theme: '' }], searches: [] });
    const { editCostKrw } = await import('@/lib/billing/gauge');
    assert.equal(chargedKrw, editCostKrw({ usage: [usage('chat'), usage('plan')], googleSearches: 0, routes: 0, domestic: true, video: null }));
  });
});

describe('오케스트레이터 실패 처리 (3.9)', () => {
  it('AI 실패는 1번만 다시 부르고, 그래도 실패하면 planning에 멈춤(실패 기록용 에러를 돌려줌)', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c, {
      async area() {
        calls.area++;
        throw new AiCallError('timeout');
      },
    });
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planning' };
    const { response: r, failure } = await runTripTurn(ask({ state, continue: true }), ctxOf(), deps);
    assert.equal(r.kind, 'failed');
    assert.equal(r.error, 'ai_failed');
    assert.equal(r.state.phase, 'planning');
    assert.ok(failure instanceof AiCallError);
    assert.equal(calls.area, 2);
  });

  it('다시 부르면 성공하는 실패는 넘어감', async () => {
    const c = await conditionsOf('D1');
    let n = 0;
    const { deps } = fakeDeps(c, {
      async area(input) {
        if (n++ === 0) throw new AiCallError('busy');
        return { skeleton: skeletonOf(input.conditions), reply: '', changed: [], usage: usage('chat') };
      },
    });
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planning' };
    const r = (await runTripTurn(ask({ state, continue: true }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'progress');
    assert.equal(n, 2);
  });

  it('시간이 모자라면 다시 부르지 않음', async () => {
    const c = await conditionsOf('D1');
    let t = 0;
    const { deps, calls } = fakeDeps(c, {
      async plan() {
        calls.plan++;
        t += 90_000 - RETRY_MIN_MS + 1;
        throw new AiCallError('slow');
      },
    });
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planning', skeleton: skeletonOf(c) };
    const r = (await runTripTurn(ask({ state, continue: true }), ctxOf('user-1', () => t), deps)).response;
    assert.equal(r.kind, 'failed');
    assert.equal(calls.plan, 1);
  });

  it('일정 단계가 실패해도 뼈대는 남고, 다음 continue는 뼈대를 다시 짜지 않고 일정부터', async () => {
    const c = await conditionsOf('D1');
    let fail = true;
    const { deps, calls } = fakeDeps(c, {
      async plan(input, ctx) {
        calls.plan++;
        if (fail) throw new AiCallError('down');
        ctx.spend(usage('plan'));
        return { plan: planOf(input.conditions), reply: '', usage: [] };
      },
    });
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planning', skeleton: skeletonOf(c) };
    const r1 = (await runTripTurn(ask({ state, continue: true }), ctxOf(), deps)).response;
    assert.equal(r1.kind, 'failed');
    assert.ok(r1.state.skeleton);
    fail = false;
    const r2 = (await runTripTurn(ask({ state: r1.state, continue: true }), ctxOf(), deps)).response;
    assert.equal(r2.kind, 'plan');
    assert.equal(calls.area, 0);
  });

  it('입력 오류(후보 없음)는 다시 부르지 않고 그 코드로', async () => {
    const c = await conditionsOf('D1');
    const noCandidates = new Error('no_candidates');
    const { deps, calls } = fakeDeps(c, {
      async plan() {
        calls.plan++;
        throw noCandidates;
      },
      isInputError: (e) => (e === noCandidates ? 'no_candidates' : null),
    });
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planning', skeleton: skeletonOf(c) };
    const { response: r, failure } = await runTripTurn(ask({ state, continue: true }), ctxOf(), deps);
    assert.equal(r.error, 'no_candidates');
    assert.equal(failure, null);
    assert.equal(calls.plan, 1);
  });

  it('조건 이해 실패는 상태를 바꾸지 않는 HTTP 오류(TurnError ai_failed)', async () => {
    const c = await conditionsOf('D1');
    const { deps } = fakeDeps(c, {
      async concierge() {
        throw new AiCallError('nope');
      },
    });
    await assert.rejects(runTripTurn(ask({ message: '부산' }), ctxOf(), deps), (e) => e instanceof TurnError && e.code === 'ai_failed');
  });

  it('맞지 않는 요청: collecting에서 continue, 일정 없이 confirm, 빈 차례', async () => {
    const c = await conditionsOf('D1');
    const { deps } = fakeDeps(c);
    const bad = (e: unknown) => e instanceof TurnError && e.code === 'bad_request';
    await assert.rejects(runTripTurn(ask({ continue: true }), ctxOf(), deps), bad);
    await assert.rejects(runTripTurn(ask({ confirm: { message: 'x', scope: { days: [], searches: [] } } }), ctxOf(), deps), bad);
    await assert.rejects(runTripTurn(ask({}), ctxOf(), deps), bad);
  });

  it('남의 여행(게이지 없음)이면 not_found', async () => {
    const c = await conditionsOf('D1');
    const { deps } = fakeDeps(c, { readGauge: async () => null });
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planned', skeleton: skeletonOf(c), plan: planOf(c), tripId: TRIP };
    await assert.rejects(runTripTurn(ask({ state, message: '둘째 날 바꿔 줘' }), ctxOf(), deps), (e) => e instanceof TurnError && e.code === 'not_found');
  });
});

describe('즉석 유튜브 검색 (4.6c)', () => {
  async function withSkeleton(c: TripConditions, deps: TurnDeps) {
    const state: TripState = { ...initialState(), conditions: c, ready: true, phase: 'planning' };
    return (await runTripTurn(ask({ state, continue: true }), ctxOf(), deps)).response.state;
  }

  it('검색·읽기를 했으면 일정 전에 따로 한 차례(youtube), 일정은 다음 차례(영상 장소는 연결돼 장소 수집의 유튜브 후보로)', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c, {
      async instant() {
        calls.instant++;
        return { videoIds: ['abcdefghijk'], ran: true };
      },
    });
    const state = await withSkeleton(c, deps);

    const ctx = ctxOf();
    const yt = (await runTripTurn(ask({ state, continue: true }), ctx, deps)).response;
    assert.equal(yt.kind, 'progress');
    assert.equal(yt.stage, 'youtube');
    assert.equal(yt.continue, true);
    assert.deepEqual(yt.state.instant, { city: c.destination!.city, videoIds: ['abcdefghijk'] });
    assert.equal(calls.plan, 0);
    assert.ok(ctx.steps.some((e) => e.step === 'youtube:done'));

    const done = (await runTripTurn(ask({ state: yt.state, continue: true }), ctxOf(), deps)).response;
    assert.equal(done.kind, 'plan');
    assert.deepEqual([calls.instant, calls.plan], [1, 1]);
  });

  it('수집 도시(할 일 없음)는 같은 차례에 바로 일정, 같은 여행지면 다시 찾지 않음', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c);
    const state = await withSkeleton(c, deps);
    const r = (await runTripTurn(ask({ state, continue: true }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'plan');
    assert.equal(calls.instant, 1);
    assert.deepEqual(r.state.instant, { city: c.destination!.city, videoIds: [] });

    // 일정 단계가 실패해 다시 continue해도 같은 여행지는 즉석 검색을 다시 안 함
    const again = (await runTripTurn(ask({ state: { ...r.state, phase: 'planning', plan: null }, continue: true }), ctxOf(), deps)).response;
    assert.equal(again.kind, 'plan');
    assert.equal(calls.instant, 1);
  });

  it('여행지가 바뀌면 다시 찾고, 즉석 검색이 실패해도 영상 없이 일정', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c, {
      async instant() {
        calls.instant++;
        throw new Error('youtube down');
      },
    });
    const state = await withSkeleton(c, deps);
    const r = (await runTripTurn(ask({ state: { ...state, instant: { city: '다른 도시', videoIds: ['abcdefghijk'] } }, continue: true }), ctxOf(), deps)).response;
    assert.equal(calls.instant, 1);
    assert.equal(r.kind, 'plan');
    assert.deepEqual(r.state.instant, { city: c.destination!.city, videoIds: [] });
  });

  it('AI가 없으면 검색 할당량을 쓰기 전에 멈춤', async () => {
    const c = await conditionsOf('D1');
    const { deps, calls } = fakeDeps(c, { ai: { chat: () => chat, plan: () => ({ ...planModel, ready: false }) } });
    const state = await withSkeleton(c, deps);
    const r = (await runTripTurn(ask({ state, continue: true }), ctxOf(), deps)).response;
    assert.equal(r.kind, 'failed');
    assert.equal(r.error, 'ai_not_configured');
    assert.equal(calls.instant, 0);
  });
});

describe('상태 읽기 (3.9)', () => {
  it('모르는 칸은 버리고, 일정 없는 planned는 collecting으로', () => {
    const s = readTripState({ phase: 'planned', plan: null, videos: ['abcdefghijk', 'bad', 1], tripId: 'nope', gauge: { used: 'x' }, asked: ['dates', 3] });
    assert.equal(s.phase, 'collecting');
    assert.deepEqual(s.videos, ['abcdefghijk']);
    assert.equal(s.tripId, null);
    assert.equal(s.gauge, null);
    assert.deepEqual(s.asked, ['dates']);
    assert.deepEqual(readTripState(null), initialState());
    assert.deepEqual(readTripState({ instant: { city: '교토', videoIds: ['abcdefghijk', 'x'] } }).instant, { city: '교토', videoIds: ['abcdefghijk'] });
    assert.equal(readTripState({ instant: { videoIds: [] } }).instant, null);
  });
});
