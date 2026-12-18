import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PlanItem, TripPlan } from '@/lib/agent/plan';
import type { Place } from '@/lib/places/types';
import { UNKNOWN_PLACE_NAME, googlePlaceIds, placesToFetch, readPlanToSave, readSavedChat, toSavedPlan, withFreshPlaces } from './saved';

const google: Place = {
  provider: 'google',
  providerPlaceId: 'ChIJ-abc',
  name: '이치란 라멘 시부야',
  nameLocal: '一蘭',
  category: '식당',
  address: '도쿄 시부야',
  location: { lat: 35.66, lng: 139.7 },
  phone: '03-0000',
  url: 'https://maps.google.com/?cid=1',
  rating: 4.4,
  ratingCount: 9000,
  priceLevel: 2,
  priceRange: { min: 1000, max: 2000, currency: 'JPY' },
  openingHours: { periods: [{ day: 6, open: '1000', close: '2200' }], source: 'google' },
  isDomestic: false,
  city: '도쿄',
};
const kakao: Place = { provider: 'kakao', providerPlaceId: '123', name: '해운대', category: '관광지', address: '부산', location: { lat: 35.1, lng: 129.1 }, isDomestic: true, city: '부산' };

const item = (place: Place, start = '12:00', end = '13:00'): PlanItem => ({
  candidateId: 'p1', place, start, end, minutes: 60, why: '줄 서는 라멘', youtube: null, mustVisit: null, hours: 'open', hoursChecked: true,
  legToNext: { mode: 'transit', durationMin: 20, distanceM: 3000, line: '야마노테선', fare: null, source: 'google', mapUrl: null, path: [[139.7, 35.66], [139.71, 35.67]] },
});
// 2027-01-16은 토요일
const plan = (items: PlanItem[]): TripPlan => ({
  days: [{ day: 1, date: '2027-01-16', weekday: '토', kind: 'full', start: '10:00', end: '21:00', note: '', areas: ['시부야'], theme: '', items }],
  lodging: null,
  missingMustVisit: [],
  stats: {} as TripPlan['stats'],
  checks: { found: 1, rewritten: [], removed: ['이치란 라멘 시부야'], trimmed: [], rejected: null, issues: [] },
  budget: null,
  anchors: { arrive: { kind: 'arrive', name: '하네다 공항', location: { lat: 35.55, lng: 139.78 } }, depart: null, lodging: { kind: 'lodging', name: '시부야', location: { lat: 35.66, lng: 139.7 } } },
} as unknown as TripPlan);

describe('일정 저장(5.1): 구글 약관', () => {
  it('구글 장소는 ID·좌표·우리 분류만 남김', () => {
    const p = toSavedPlan(plan([item(google)]), false).days[0].items[0].place;
    assert.equal(p.providerPlaceId, 'ChIJ-abc');
    assert.deepEqual(p.location, google.location);
    assert.equal(p.category, '식당');
    assert.equal(p.name, '');
    for (const k of ['nameLocal', 'address', 'phone', 'rating', 'ratingCount', 'priceLevel', 'priceRange', 'openingHours'] as const) assert.ok(p[k] == null, `${k} 없음`);
    assert.ok(!JSON.stringify(toSavedPlan(plan([item(google)]), false)).includes('이치란'), '이름이 어디에도 안 남음');
  });
  it('경로 선을 빼고, 해외 공항 이름은 우리 말로', () => {
    const s = toSavedPlan(plan([item(google)]), false);
    assert.equal(s.days[0].items[0].legToNext?.path, null);
    assert.equal(s.anchors?.arrive?.name, '도착 공항');
    assert.equal(s.anchors?.lodging?.name, '시부야');
    assert.equal(s.booking, undefined);
  });
  it('카카오 장소는 그대로', () => {
    assert.deepEqual(toSavedPlan(plan([item(kakao)]), true).days[0].items[0].place, kakao);
  });
  it('화면이 보낸 일정을 읽어 저장 모양으로(날씨는 날짜 칸만 이어 붙임)', () => {
    const raw = { ...plan([item(google)]), weather: { '2027-01-16': { date: '2027-01-16', condition: 'rain' }, bad: { date: 'x' } } };
    const s = readPlanToSave(raw, false)!;
    assert.equal(s.days[0].items[0].place.name, '');
    assert.deepEqual(Object.keys(s.weather ?? {}), ['2027-01-16']);
    assert.equal(readPlanToSave({ days: [] }, false), null);
  });
});

describe('다시 열기(5.1)', () => {
  it('새로 받은 구글 장소를 채우고 영업 여부를 다시 확인', () => {
    const saved = toSavedPlan(plan([item(google, '12:00', '13:00'), item({ ...google, providerPlaceId: 'ChIJ-gone' })]), false);
    assert.deepEqual(googlePlaceIds(saved), ['ChIJ-abc', 'ChIJ-gone']);
    const fresh = new Map([['ChIJ-abc', { ...google, category: '기타' as const, location: { lat: 0, lng: 0 } }]]);
    const out = withFreshPlaces(saved, fresh).days[0].items;
    assert.equal(out[0].place.name, '이치란 라멘 시부야');
    assert.equal(out[0].place.category, '식당', '분류는 저장된 우리 분류');
    assert.deepEqual(out[0].place.location, google.location, '좌표는 저장된 값');
    assert.equal(out[0].hours, 'open');
    assert.equal(out[1].place.name, UNKNOWN_PLACE_NAME, '못 받은 곳은 자리 이름');
    assert.equal(out[1].hours, 'unknown');
  });
  it('받을 곳: 이름이 비었거나 지난번에 못 받은 구글 장소만(카카오·받은 곳 제외)', () => {
    const saved = toSavedPlan(plan([item(google), item(kakao), item({ ...google, providerPlaceId: 'ChIJ-gone' })]), false);
    assert.deepEqual(placesToFetch(saved), ['ChIJ-abc', 'ChIJ-gone']);
    const once = withFreshPlaces(saved, new Map([['ChIJ-abc', google]]));
    assert.deepEqual(placesToFetch(once), ['ChIJ-gone'], '못 받은 곳만 다시');
    assert.deepEqual(placesToFetch(withFreshPlaces(once, new Map([['ChIJ-gone', { ...google, providerPlaceId: 'ChIJ-gone' }]]))), []);
  });
  it('영업시간 밖이면 closed', () => {
    const saved = toSavedPlan(plan([item(google, '08:00', '09:00')]), false);
    assert.equal(withFreshPlaces(saved, new Map([['ChIJ-abc', google]])).days[0].items[0].hours, 'closed');
  });
});

describe('대화 글 저장(5.1)', () => {
  it('모양에 맞춤: 일정 카드는 자리만, 모르는 칸·빈 말은 버림', () => {
    const chat = readSavedChat([
      { role: 'user', text: '도쿄 2박 3일' },
      { role: 'ai', text: '짰어요', plan: { days: [] }, changed: [2, 'x', 99] },
      { role: 'ai', text: '바꿨어요', plan: true, changed: [2], thought: { seconds: 3 } },
      { role: 'user', text: '   ' },
      { role: 'system', text: '무시' },
      'x',
    ]);
    assert.deepEqual(chat, [
      { role: 'user', text: '도쿄 2박 3일' },
      { role: 'ai', text: '짰어요', changed: [2] },
      { role: 'ai', text: '바꿨어요', plan: true, changed: [2] },
    ]);
  });
  it('뒤에서부터 200개', () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ role: 'user', text: String(i) }));
    const chat = readSavedChat(many);
    assert.equal(chat.length, 200);
    assert.equal(chat[0].text, '50');
  });
});
