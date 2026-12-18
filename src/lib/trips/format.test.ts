import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isPastTrip, tripDates, tripMeta } from './format';

describe('내 여행 카드 글자(5.1)', () => {
  it('날짜', () => {
    assert.equal(tripDates('2026-12-20', '2026-12-23'), '12월 20일–23일 · 3박 4일');
    assert.equal(tripDates('2026-12-30', '2027-01-02'), '12월 30일–1월 2일 · 3박 4일');
    assert.equal(tripDates('2027-01-09', '2027-01-09'), '1월 9일 · 당일');
    assert.equal(tripDates(null, null), '날짜 미정');
  });
  it('인원·장소 수', () => {
    assert.equal(tripMeta({ travelers: 2, places: 9 }), '2명 · 장소 9곳');
    assert.equal(tripMeta({ travelers: null, places: 0 }), '');
  });
  it('다녀온 여행', () => {
    assert.equal(isPastTrip({ startDate: '2026-12-01', endDate: '2026-12-03' }, '2026-12-18'), true);
    assert.equal(isPastTrip({ startDate: '2026-12-18', endDate: '2026-12-20' }, '2026-12-18'), false);
  });
});
