/**
 * "다른 곳으로 바꾸기" 테스트 (WBS 4.8). 네트워크 없이(후보 모으기를 바꿔 끼우고, 1km 안 장소라 도보 계산만) 확인합니다.
 * 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { OpeningHours, Place, Weekday } from '@/lib/places/types';
import { emptyConditions, type TripConditions } from './conditions';
import { toPlanLeg, type PlanCandidate, type PlanDay, type PlanItem, type PlanLeg, type TripPlan } from './plan';
import { planLegToRoute, rankSwaps, swapPlace } from './plan-swap';
import { applySwap, swapBlocked, swapItem } from './swap';

const place = (id: string, name: string, lat: number, extra: Partial<Place> = {}): Place => ({
  provider: 'kakao',
  providerPlaceId: id,
  name,
  category: '관광지',
  location: { lat, lng: 129.21 },
  isDomestic: true,
  ...extra,
});

const walk = (min: number): PlanLeg => ({ mode: 'walk', durationMin: min, distanceM: min * 70, line: null, fare: null, source: 'computed', mapUrl: null });

const item = (id: string, p: Place, start: string, end: string, extra: Partial<PlanItem> = {}): PlanItem => ({
  candidateId: id,
  place: p,
  start,
  end,
  minutes: 60,
  why: '',
  youtube: null,
  mustVisit: null,
  hours: 'open',
  hoursChecked: true,
  legToNext: null,
  ...extra,
});

const day = (n: number, date: string, weekday: string, items: PlanItem[], extra: Partial<PlanDay> = {}): PlanDay => ({
  day: n,
  date,
  weekday,
  kind: 'full',
  start: '09:00',
  end: '21:00',
  estimated: false,
  note: '',
  areas: ['황리단길'],
  theme: '',
  items,
  ...extra,
});

const every = (open: string, close: string, closedDays: Weekday[] = []): OpeningHours => ({
  periods: ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter((d) => !closedDays.includes(d)).map((d) => ({ day: d, open, close })),
  closedDays,
  source: 'tour_api',
});

const cond: TripConditions = { ...emptyConditions(), destination: { city: '경주', country: 'KR', isDomestic: true }, travelers: 2, adults: 2, startDate: '2027-03-01', endDate: '2027-03-03', nights: 2 };

// 2일차(화): 관광지 → 식당(바꿀 칸) → 카페. 1일차엔 라멘집이 있음
const sight = place('a', '대릉원', 35.835);
const lunch = place('b', '교리김밥', 35.836, { category: '식당' });
const cafe = place('c', '카페 온', 35.837, { category: '카페' });
const plan: TripPlan = {
  days: [
    day(1, '2027-03-01', '월', [item('p1', place('r', '경주 라멘', 35.83, { category: '식당' }), '12:00', '13:00')]),
    day(2, '2027-03-02', '화', [
      item('p2', sight, '10:00', '11:30', { minutes: 90, legToNext: walk(2) }),
      item('p3', lunch, '12:00', '13:00', { legToNext: walk(2) }),
      item('p4', cafe, '13:30', '14:30'),
    ]),
    day(3, '2027-03-03', '수', [], { kind: 'half', end: '17:00' }),
  ],
  lodging: null,
  missingMustVisit: [],
  stats: undefined as unknown as TripPlan['stats'],
  checks: { found: 0, rewritten: [], removed: [], trimmed: [], rejected: null, issues: [] },
  budget: null,
};

const cand = (id: string, p: Place, extra: Partial<PlanCandidate> = {}): PlanCandidate => ({ id, place: p, source: 'search', area: null, mustVisit: null, youtube: null, hoursChecked: true, ...extra });

const pool: PlanCandidate[] = [
  cand('x1', place('ramen2', '황리단길 라멘', 35.8362, { category: '식당' })), // 1일차와 같은 메뉴
  cand('x2', place('closed', '한우 정식', 35.8361, { category: '식당', openingHours: every('1100', '2100', [2]) })), // 화요일 휴무
  cand('x3', place('noodle', '경주 국수', 35.8363, { category: '식당', rating: 4.5, openingHours: every('1000', '2000') })),
  cand('x4', place('cafe2', '카페 둘', 35.8364, { category: '카페' })), // 종류가 다름
  cand('x5', place('far', '먼 식당', 35.95, { category: '식당' })), // 10km 넘게 떨어짐
  cand('x6', sight), // 이미 일정에 있음
  cand('x8', place('noodle2', '경주 국수 2호점 옆집', 35.83635, { category: '식당', rating: 4.0, ratingCount: 3 })), // 경주 국수와 5m: 둘 중 하나만
  cand('x7', place('soup', '경주 해장국', 35.8345, { category: '식당', rating: 4.1 }), { youtube: { mentions: 3, videoId: 'v', timestampSeconds: null, note: null } }),
];

describe('4.8 다른 곳으로 바꾸기', () => {
  it('같은 종류·그 시각에 여는·가까운·아직 없는 메뉴만, 영상·평점 순, 붙어 있는 곳은 하나만', () => {
    const ranked = rankSwaps(pool, { plan, day: plan.days[1], at: 1, c: cond });
    assert.deepEqual(ranked.map((x) => x.id), ['x7', 'x3']);
  });

  it('바꾼 뒤 그날 시간표·구간을 다시 맞추고 검증을 통과한 곳만 돌려줌', async () => {
    const r = await swapPlace(cond, plan, 2, 'p3', { collect: async () => ({ candidates: pool, areaCenters: [], calls: { kakao: 1, google: 0 } }) });
    assert.equal(r.options.length, 2);
    for (const o of r.options) {
      const placed = swapItem(o)!;
      assert.equal(o.day.items.length, 3);
      assert.equal(o.day.items[1].candidateId, o.candidateId);
      assert.notEqual(placed.place.providerPlaceId, 'b');
      assert.equal(placed.hours === 'closed', false);
      assert.ok(placed.why.length > 0);
      // 바뀌지 않은 칸은 그대로, 새 곳과 이어지는 구간은 다시 계산
      assert.equal(o.day.items[0].place.providerPlaceId, 'a');
      assert.ok(o.day.items[0].legToNext);
      assert.equal(o.issues.some((i) => i.day === 2), false);
    }
    assert.equal(r.calls.routes, 0); // 1km 안이라 경로 API 안 부름
    const next = applySwap(plan, r.options[0]);
    assert.equal(next.days[1].items[1].place.name, swapItem(r.options[0])!.place.name);
    assert.equal(next.days[0], plan.days[0]);
  });

  it('꼭 갈 곳은 바꾸지 않고, 일정에 없는 칸은 오류', async () => {
    const must: TripPlan = { ...plan, days: plan.days.map((d) => (d.day === 2 ? { ...d, items: d.items.map((i) => (i.candidateId === 'p3' ? { ...i, mustVisit: '교리김밥' } : i)) } : d)) };
    assert.equal(swapBlocked(must.days[1].items[1]), '꼭 갈 곳이라 바꾸지 않아요.');
    let called = false;
    const r = await swapPlace(cond, must, 2, 'p3', { collect: async () => ((called = true), { candidates: pool, areaCenters: [], calls: { kakao: 0, google: 0 } }) });
    assert.deepEqual(r.options, []);
    assert.equal(called, false);
    await assert.rejects(swapPlace(cond, plan, 2, 'nope'), /not_found/);
  });

  it('화면의 이동 구간을 되돌려도 같은 구간으로 보임', () => {
    const l: PlanLeg = { mode: 'transit', durationMin: 23, distanceM: 5200, line: '버스 10 → 지하철 2호선', fare: { amount: 1500, currency: 'KRW' }, source: 'kakao', mapUrl: 'https://map.kakao.com', path: [[129.2, 35.8], [129.21, 35.81]] };
    const back = toPlanLeg(planLegToRoute(l));
    assert.equal(back.durationMin, 23);
    assert.equal(back.line, l.line);
    assert.deepEqual(back.fare, l.fare);
    assert.equal(back.path?.length, 2);
    assert.equal(toPlanLeg(planLegToRoute({ ...l, mode: 'drive', line: '택시' }), undefined).line, '택시');
  });
});
