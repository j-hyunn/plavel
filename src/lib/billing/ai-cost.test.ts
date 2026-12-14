import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aiCallRow, modelCostUsd, modelPrice, operatingCostKrw } from './ai-cost';
import { costCapHit, kstPeriodStart, readCostCaps } from './cost-cap';

test('실제 모델 단가: Sonnet 5.5 $2/$10, terra $1/$5, 모르는 모델은 null', () => {
  assert.equal(modelCostUsd('claude-sonnet-5-5', 10_000, 3_000), 0.05);
  assert.equal(modelCostUsd('gpt-6.1-terra', 10_000, 3_000), 0.025);
  assert.equal(modelCostUsd('mystery-model', 10_000, 3_000), null);
  // 꼬리가 붙어도 앞부분으로 찾음(더 긴 이름 우선)
  assert.deepEqual(modelPrice('claude-sonnet-5-5-20261201'), { input: 2, output: 10 });
});

test('운영 원가: 대화·일정은 개발(Claude) 중에도 terra, 영상은 Gemini', () => {
  assert.equal(operatingCostKrw('claude', 10_000, 3_000), 33);
  assert.equal(operatingCostKrw('openai', 10_000, 3_000), 33);
  // 91,000 × 0.25 + 2,000 × 1.5 = $0.02575 → 33.99원
  assert.equal(operatingCostKrw('gemini', 91_000, 2_000), 33.99);
});

test('기록 한 줄: 공급자 이름을 DB 값으로, 실패는 토큰·원가 없이', () => {
  const ok = aiCallRow({ provider: 'claude', model: 'claude-sonnet-5-5', purpose: 'plan', userId: 'u', inputTokens: 10_000, outputTokens: 3_000, durationMs: 1200 });
  assert.equal(ok.provider, 'anthropic');
  assert.equal(ok.cost_usd, 0.05);
  assert.equal(ok.cost_krw, 33);
  assert.equal(ok.ok, true);
  assert.equal(ok.trip_id, null);
  const bad = aiCallRow({ provider: 'openai', model: 'gpt-6.1-terra', purpose: 'conditions', ok: false, error: 'x'.repeat(2000) });
  assert.equal(bad.ok, false);
  assert.equal(bad.input_tokens, null);
  assert.equal(bad.cost_krw, null);
  assert.equal(bad.error?.length, 1000);
});

test('비용 상한: 비우면 없음, 이상이면 걸림, 넓은 것부터', () => {
  assert.deepEqual(readCostCaps({}), { dailyKrw: null, monthlyKrw: null, userDailyKrw: null });
  const caps = readCostCaps({ AI_COST_CAP_DAILY_KRW: '50000', AI_COST_CAP_MONTHLY_KRW: '1000000', AI_COST_CAP_USER_DAILY_KRW: 'abc' });
  assert.deepEqual(caps, { dailyKrw: 50000, monthlyKrw: 1000000, userDailyKrw: null });
  assert.equal(costCapHit(caps, { dayKrw: 49_999, monthKrw: 10 }), null);
  assert.equal(costCapHit(caps, { dayKrw: 50_000, monthKrw: 10 }), 'daily');
  assert.equal(costCapHit(caps, { dayKrw: 60_000, monthKrw: 1_000_000 }), 'monthly');
  assert.equal(costCapHit({ dailyKrw: null, monthlyKrw: null, userDailyKrw: 500 }, { dayKrw: 0, monthKrw: 0, userDayKrw: 500 }), 'user_daily');
});

test('기준 시각은 한국 시간 자정·1일', () => {
  // 한국 시간 12/14 08:00 = UTC 12/13 23:00
  const now = new Date('2026-12-13T23:00:00Z');
  assert.equal(kstPeriodStart('day', now), '2026-12-13T15:00:00.000Z');
  assert.equal(kstPeriodStart('month', now), '2026-11-30T15:00:00.000Z');
});
