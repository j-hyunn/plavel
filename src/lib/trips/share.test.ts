import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TripPlan } from '@/lib/agent/plan';
import { initialState } from '@/lib/agent/orchestrator';
import { copiedChat, copiedState, isShareSlug, newShareSlug, SHARE_SLUG_LENGTH, shareDescription, shareTitle, shareUrl } from './share';

const plan = { days: [{ items: [{}, {}, {}] }, { items: [{}, {}] }] } as unknown as TripPlan;

describe('공유 링크(5.2)', () => {
  it('주소 글자', () => {
    const a = newShareSlug();
    assert.equal(a.length, SHARE_SLUG_LENGTH);
    assert.ok(isShareSlug(a));
    assert.notEqual(a, newShareSlug());
    // 헷갈리는 글자·여행 ID 모양은 받지 않음
    assert.equal(isShareSlug('0O1lIabcdefg'), false);
    assert.equal(isShareSlug('3f1b2c4d-aaaa-bbbb-cccc-1234567890ab'), false);
    assert.equal(isShareSlug(null), false);
  });
  it('거절 샘플링: 큰 바이트는 버림', () => {
    let first = true;
    const slug = newShareSlug((n) => {
      const out = new Uint8Array(n).fill(first ? 255 : 0);
      first = false;
      return out;
    });
    assert.equal(slug, 'a'.repeat(SHARE_SLUG_LENGTH));
  });
  it('주소', () => {
    assert.equal(shareUrl('https://plavel.me/', 'abcdefghijkm'), 'https://plavel.me/t/abcdefghijkm');
  });
  it('미리보기 글자', () => {
    const s = { city: '도쿄', startDate: '2026-12-20', endDate: '2026-12-23', travelers: 2, plan };
    assert.equal(shareTitle(s), '도쿄 3박 4일 여행');
    assert.equal(shareDescription(s), '12월 20일–23일 · 2명 · 장소 5곳. Plavel에서 대화로 짠 일정이에요.');
    assert.equal(shareTitle({ city: '전주', startDate: '2027-01-09', endDate: '2027-01-09' }), '전주 당일 여행');
    assert.equal(shareTitle({ city: null, startDate: null, endDate: null }), '여행');
  });
});

describe('내 여행에 담기(5.3)', () => {
  it('조건·뼈대는 가져오고 영상·일정·여행 ID·게이지는 빼고 일정 나온 단계로', () => {
    const s = { ...initialState(), phase: 'collecting' as const, videos: ['abc'], plan, tripId: 'x', gauge: { used: 10, limit: 120 } };
    s.conditions = { ...s.conditions, travelers: 3, mustVisit: ['루브르'] };
    const out = copiedState(s) as Record<string, unknown>;
    assert.equal(out.phase, 'planned');
    assert.deepEqual(out.videos, []);
    assert.equal((out.conditions as { travelers: number }).travelers, 3);
    for (const k of ['plan', 'tripId', 'gauge']) assert.equal(k in out, false);
  });
  it('첫 대화는 일정 카드 하나', () => {
    const chat = copiedChat();
    assert.equal(chat.length, 1);
    assert.deepEqual({ ...chat[0], text: '' }, { role: 'ai', text: '', plan: true });
  });
});
