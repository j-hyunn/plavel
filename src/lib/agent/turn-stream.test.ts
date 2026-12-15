import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TurnEvent, TurnResponse } from '@/lib/types/agent';
import type { ChatAi } from './ai';
import { createAgentContext, runAgent, type Agent } from './harness';
import { eventStream, readTurnStream, traceEvent } from './turn-stream';

const ai: ChatAi = { provider: 'claude', model: 'claude-sonnet-5-5', apiKey: '', ready: true };
const response = { kind: 'reply', stage: 'conditions', reply: '네' } as unknown as TurnResponse;
const enc = new TextEncoder();

test('trace 줄 중 단계 시작·끝·실패만 진행 이벤트로', () => {
  assert.deepEqual(traceEvent({ step: 'scout:done', at: 1234.6 }), { type: 'step', step: 'scout', status: 'done', at: 1235 });
  assert.deepEqual(traceEvent({ step: 'revise:failed', at: 1, data: 'x' }), { type: 'step', step: 'revise', status: 'failed', at: 1 });
  assert.equal(traceEvent({ step: 'router', at: 1, data: { intent: 'edit' } }), null);
  assert.equal(traceEvent({ step: 'unknown:done', at: 1 }), null);
});

test('ctx.trace가 onTrace로 흘러가고, onTrace 오류는 에이전트를 멈추지 않음', async () => {
  const seen: string[] = [];
  const ctx = createAgentContext({ ai, purpose: 'plan', onTrace: (t) => { seen.push(t.step); throw new Error('끊김'); } });
  const agent: Agent<number, number> = { name: 'day', run: async (n) => n + 1 };
  assert.equal(await runAgent(agent, 1, ctx), 2);
  assert.deepEqual(seen, ['day:start', 'day:done']);
});

test('스트림: 단계 이벤트 다음 마지막 줄에 결과', async () => {
  const stream = eventStream(async (emit) => {
    emit({ type: 'step', step: 'scout', status: 'start', at: 0 });
    emit({ type: 'step', step: 'scout', status: 'done', at: 5 });
    return { type: 'result', response };
  });
  const got: TurnEvent[] = [];
  const out = await readTurnStream(stream, (e) => got.push(e));
  assert.deepEqual(got.map((e) => (e.type === 'step' ? `${e.step}:${e.status}` : e.type)), ['scout:start', 'scout:done']);
  assert.deepEqual(out, { ok: true, last: { type: 'result', response } });
});

test('스트림: 오래 걸리면 ping, run이 throw하면 error 줄', async () => {
  const stream = eventStream(async () => {
    await new Promise((r) => setTimeout(r, 35));
    throw new Error('x');
  }, { pingMs: 10 });
  const got: TurnEvent[] = [];
  const out = await readTurnStream(stream, (e) => got.push(e));
  assert.ok(got.filter((e) => e.type === 'ping').length >= 2);
  assert.deepEqual(out, { ok: true, last: { type: 'error', error: 'ai_failed', status: 500 } });
});

test('읽기: 결과 없이 끝나면 cut, 줄이 쪼개져 와도 읽음', async () => {
  const half = '{"type":"step","step":"day",';
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(enc.encode(half));
      c.enqueue(enc.encode('"status":"start","at":1}\n'));
      c.close();
    },
  });
  const got: TurnEvent[] = [];
  assert.deepEqual(await readTurnStream(body, (e) => got.push(e)), { ok: false, reason: 'cut' });
  assert.equal(got.length, 1);
});

test('읽기: 아무것도 안 오면 idle로 멈춤(화면이 멈추지 않음)', async () => {
  const body = new ReadableStream<Uint8Array>({ start() {} });
  const t = Date.now();
  assert.deepEqual(await readTurnStream(body, () => {}, { idleMs: 30 }), { ok: false, reason: 'idle' });
  assert.ok(Date.now() - t < 1000);
});

test('화면이 끊겨도(cancel) run은 끝까지 돌고 기록할 수 있음', async () => {
  let finished = false;
  const stream = eventStream(async (emit) => {
    emit({ type: 'step', step: 'day', status: 'start', at: 0 });
    await new Promise((r) => setTimeout(r, 20));
    emit({ type: 'step', step: 'day', status: 'done', at: 20 });
    finished = true;
    return { type: 'result', response };
  });
  await stream.cancel();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(finished, true);
});
