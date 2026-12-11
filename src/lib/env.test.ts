/**
 * 토스페이먼츠 키 상태 판별 테스트. 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tossKeyShape, tossPaymentsMode } from './env';

describe('tossPaymentsMode', () => {
  it('키가 둘 다 없으면 null', () => {
    assert.equal(tossPaymentsMode('', ''), null);
  });
  it('테스트 키 한 쌍이면 test', () => {
    assert.equal(tossPaymentsMode('test_ck_abc', 'test_sk_abc'), 'test');
    assert.equal(tossPaymentsMode('test_gck_abc', 'test_gsk_abc'), 'test');
  });
  it('실결제 키 한 쌍이면 live', () => {
    assert.equal(tossPaymentsMode('live_ck_abc', 'live_sk_abc'), 'live');
  });
  it('하나만 있거나, 섞였거나, 자리가 바뀌면 mismatch', () => {
    assert.equal(tossPaymentsMode('test_ck_abc', ''), 'mismatch');
    assert.equal(tossPaymentsMode('', 'test_sk_abc'), 'mismatch');
    assert.equal(tossPaymentsMode('test_ck_abc', 'live_sk_abc'), 'mismatch');
    assert.equal(tossPaymentsMode('test_sk_abc', 'test_ck_abc'), 'mismatch');
  });
});

describe('tossKeyShape', () => {
  it('앞뒤 공백은 무시하고 종류를 알려 줌', () => {
    assert.equal(tossKeyShape('  test_ck_abc\n', 'c'), 'test');
    assert.equal(tossKeyShape('', 's'), 'missing');
    assert.equal(tossKeyShape('test_sk_abc', 'c'), 'invalid');
    assert.equal(tossKeyShape('"test_sk_abc"', 's'), 'invalid');
  });
});
