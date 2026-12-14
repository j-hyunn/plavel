import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aiCostKrw, crossedWarning, editCostKrw, videoCostKrw, estimateEditKrw, gaugeLimit, gaugePercent, gaugeRemaining, GOOGLE_SEARCH_KRW } from './gauge';

test('게이지 상한: 무료 국내 120·해외 180, 프리미엄 해외 3500', () => {
  assert.equal(gaugeLimit('free', true), 120);
  assert.equal(gaugeLimit('free', false), 180);
  assert.equal(gaugeLimit('premium', false), 3500);
});

test('AI 원가는 실제 모델과 상관없이 terra 단가($1/$5 per 1M, 1,320원)', () => {
  // 입력 10,000 + 출력 3,000 = $0.01 + $0.015 = $0.025 = 33원
  assert.equal(aiCostKrw([{ inputTokens: 10_000, outputTokens: 3_000 }]), 33);
  assert.equal(aiCostKrw([]), 0);
});

test('수정 원가: 국내는 경로 무료, 해외는 구글 검색·경로를 더함', () => {
  const usage = [{ inputTokens: 10_000, outputTokens: 3_000 }];
  assert.equal(editCostKrw({ usage, googleSearches: 0, routes: 8, domestic: true }), 33);
  // 33 + 검색 2번(92.4) + 경로 5번(33) = 158.4
  assert.equal(editCostKrw({ usage, googleSearches: 2, routes: 5, domestic: false }), 158.4);
  assert.ok(Math.abs(GOOGLE_SEARCH_KRW - 46.2) < 1e-9);
});

test('미리 보여 줄 대략 원가: 국내 10+12×날, 해외 56+32×날(실측 위쪽 값)', () => {
  assert.equal(estimateEditKrw(1, true), 22);
  assert.equal(estimateEditKrw(3, true), 46);
  assert.equal(estimateEditKrw(1, false), 88);
  assert.equal(estimateEditKrw(3, false), 152);
  assert.equal(estimateEditKrw(0, false), 88);
});

test('비율: 조금이라도 쓰면 최소 1%, 상한이 없으면 0', () => {
  assert.equal(gaugePercent(90, 120), 75);
  assert.equal(gaugePercent(0.3, 3500), 1);
  assert.equal(gaugePercent(10, 0), 0);
});

test('남은 양은 0 아래로 안 내려감(넘침 허용), 20% 선을 처음 넘을 때만 알림', () => {
  assert.equal(gaugeRemaining({ used: 130, limit: 120 }), 0);
  assert.equal(crossedWarning({ used: 80, limit: 120 }, { used: 100, limit: 120 }), true);
  assert.equal(crossedWarning({ used: 100, limit: 120 }, { used: 110, limit: 120 }), false);
  assert.equal(crossedWarning({ used: 10, limit: 120 }, { used: 50, limit: 120 }), false);
});

test('넣은 영상 원가: Gemini($0.25/$1.5) + 해외 장소 찾기(구글 Enterprise 46.2원)', () => {
  // 9만 입력 + 2천 출력 = $0.0255 = 33.7원, 구글 2번 92.4원
  assert.equal(videoCostKrw({ geminiInputTokens: 90_000, geminiOutputTokens: 2_000, googleSearches: 0 }), 33.7);
  assert.equal(videoCostKrw({ geminiInputTokens: 90_000, geminiOutputTokens: 2_000, googleSearches: 2 }), 126.1);
  const usage = [{ inputTokens: 10_000, outputTokens: 3_000 }];
  assert.equal(editCostKrw({ usage, googleSearches: 0, routes: 0, domestic: true, video: { geminiInputTokens: 90_000, geminiOutputTokens: 2_000, googleSearches: 0 } }), 66.7);
});
