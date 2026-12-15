import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatAi } from './ai';
import { createAgentContext, runAgent, spentByPurpose, TURN_BUDGET_MS, type Agent } from './harness';
import type { AiUsage } from './llm';

const ai: ChatAi = { provider: 'claude', model: 'claude-sonnet-5-5', apiKey: '', ready: true };
const u = (n: number): AiUsage => ({ model: 'claude-sonnet-5-5', inputTokens: n, outputTokens: n, durationMs: n });

test('spend: 쓴 때의 ctx.purpose가 붙음(따로 준 목적은 그대로), 목적별로 묶임', () => {
  const ctx = createAgentContext({ ai, purpose: 'conditions' });
  ctx.spend(u(1), { agent: 'router' });
  ctx.purpose = 'skeleton';
  ctx.spend([u(2), u(3)], { agent: 'area' });
  ctx.spend(null);
  ctx.spend(u(4), { purpose: 'user_video' });
  ctx.purpose = 'plan';
  assert.deepEqual(
    spentByPurpose(ctx).map((g) => [g.purpose, g.usage.map((x) => x.inputTokens)]),
    [
      ['conditions', [1]],
      ['skeleton', [2, 3]],
      ['user_video', [4]],
    ],
  );
  assert.equal(ctx.spent().length, 4);
  assert.deepEqual(ctx.spent('skeleton').map((x) => x.inputTokens), [2, 3]);
  assert.deepEqual(ctx.ledger.map((s) => s.agent), ['router', 'area', 'area', null]);
});

test('deadline: 기본 90초, 남은 시간은 0 아래로 내려가지 않음', () => {
  let t = 1_000;
  const ctx = createAgentContext({ ai, purpose: 'plan', now: () => t });
  assert.equal(ctx.deadline, 1_000 + TURN_BUDGET_MS);
  t += 30_000;
  assert.equal(ctx.remainingMs(), 60_000);
  t += 100_000;
  assert.equal(ctx.remainingMs(), 0);
  const short = createAgentContext({ ai, purpose: 'plan', budgetMs: 5_000, now: () => 0 });
  assert.equal(short.remainingMs(), 5_000);
});

test('runAgent: 시작·끝·실패를 trace에 남기고 에러는 그대로 던짐', async () => {
  let t = 0;
  const ctx = createAgentContext({ ai, purpose: 'plan', now: () => t });
  const ok: Agent<number, number> = {
    name: 'scout',
    async run(n, c) {
      t += 10;
      c.spend(u(n), { agent: 'scout' });
      return n * 2;
    },
  };
  const bad: Agent<void, never> = {
    name: 'day',
    async run() {
      throw new Error('boom');
    },
  };
  assert.equal(await runAgent(ok, 3, ctx), 6);
  await assert.rejects(runAgent(bad, undefined, ctx), /boom/);
  assert.deepEqual(
    ctx.steps.map((s) => [s.step, s.at]),
    [
      ['scout:start', 0],
      ['scout:done', 10],
      ['day:start', 10],
      ['day:failed', 10],
    ],
  );
  assert.equal(ctx.steps[3].data, 'boom');
  assert.equal(ctx.spent().length, 1);
});
