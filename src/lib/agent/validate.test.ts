/**
 * 코드 검증·예산·택시 규칙 테스트 (WBS 3.5). 네트워크 없이 확인합니다. 실제 AI·지도로는 npm run check:plan.
 * 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseTourFee } from '@/lib/places/fee';
import { estimatedTransitLeg } from '@/lib/places/geo';
import { googlePriceRange } from '@/lib/places/google';
import { parseKakaoCar } from '@/lib/places/kakao';
import { preferTaxi } from '@/lib/places/route';
import { taxiFare, withTaxiFare } from '@/lib/places/taxi';
import type { OpeningHours, Place, RouteLeg, Weekday } from '@/lib/places/types';
import { estimateBudget, thriftyTrip, budgetSummary } from './budget';
import { emptyConditions, type TripConditions } from './conditions';
import { avoidRest, dayAnchors, roughLeg, fitOpening, firstTrip, firstTripTip, menuKey, mergeCandidates, minStayMin, nightOnly, openAir, placeAreaCenters, schedulePlanDay, type PlanAnchor, type PlanDay, type PlanItem, type PlanLeg } from './plan';
import { gatewayOf, tidyArea } from './skeleton';
import { checkAndFix, fillGap, fillWhy, fixNearClaim, placeholderWhy, mealExtras, menuSwap, nightToEvening, openFor, placeKind, travelOutlier } from './plan-check';
import type { ChatAi } from './ai';
import type { TripSkeleton } from './skeleton';
import { mealProblems, menuRepeats, placeLimit, travelLimits, validateDay, validatePlan } from './validate';

const place = (id: string, name: string, extra: Partial<Place> = {}): Place => ({
  provider: 'kakao',
  providerPlaceId: id,
  name,
  category: '관광지',
  location: { lat: 35.8, lng: 129.2 },
  isDomestic: true,
  ...extra,
});

const every = (open: string, close: string, closedDays: Weekday[] = []): OpeningHours => ({
  periods: ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter((d) => !closedDays.includes(d)).map((day) => ({ day, open, close })),
  closedDays,
  source: 'tour_api',
});

const leg = (min: number, mode: PlanLeg['mode'] = 'transit'): PlanLeg => ({ mode, durationMin: min, distanceM: min * 300, line: null, fare: null, source: 'kakao', mapUrl: null });

const item = (id: string, name: string, start: string, end: string, extra: Partial<PlanItem> = {}): PlanItem => ({
  candidateId: id,
  place: place(id, name),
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

const planDay = (items: PlanItem[], extra: Partial<PlanDay> = {}): PlanDay => ({
  day: 1,
  date: '2027-03-01', // 월요일
  weekday: '월',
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

const cond = (p: Partial<TripConditions>): TripConditions => ({ ...emptyConditions(), destination: { city: '경주', country: 'KR', isDomestic: true }, travelers: 2, adults: 2, ...p });

describe('3.5 검증 기준', () => {
  it('아이·부모님 동반은 하루 이동 90분, 부모님·걷기 약하게는 도보 15분까지', () => {
    assert.deepEqual(travelLimits(cond({})), { legMin: 60, dayMin: 120, walkMin: null });
    assert.deepEqual(travelLimits(cond({ children: [5] })), { legMin: 60, dayMin: 90, walkMin: null });
    assert.deepEqual(travelLimits(cond({ seniors: 2 })), { legMin: 60, dayMin: 90, walkMin: 15 });
    assert.equal(travelLimits(cond({ walking: 'low' })).walkMin, 15);
  });

  it('영업시간 밖(쉬는 날·시간 밖)은 문제로, 그날 영업 시간을 같이 적음', () => {
    const museum = item('p1', '국립경주박물관', '10:00', '11:30', { hours: 'closed', place: place('1', '국립경주박물관', { openingHours: every('1000', '1800', [1]) }) });
    const cafe = item('p2', '카페', '08:00', '09:00', { hours: 'closed', place: place('2', '카페', { category: '카페', openingHours: every('1000', '2200') }) });
    const issues = validateDay(planDay([museum, cafe]), cond({}));
    assert.equal(issues.length, 2);
    assert.match(issues[0].message, /월요일 쉬는 곳/);
    assert.match(issues[1].message, /그날 영업 10:00~22:00/);
  });

  it('한 구간 60분 초과·하루 합계 초과·긴 도보(덜 걷는 일정)', () => {
    const d = planDay([
      item('p1', 'a', '09:00', '10:00', { legToNext: leg(70) }),
      item('p2', 'b', '11:10', '12:00', { legToNext: leg(40) }),
      item('p3', 'c', '12:40', '13:30', { legToNext: leg(20, 'walk') }),
      item('p4', 'd', '13:50', '15:00'),
    ]);
    const kinds = (c: TripConditions) => validateDay(d, c).map((i) => i.kind).sort();
    assert.deepEqual(kinds(cond({})), ['day_travel', 'leg_long']); // 70분 구간, 합계 130분 → 2시간 넘음
    assert.deepEqual(kinds(cond({ seniors: 2 })), ['day_travel', 'leg_long', 'walk_long']);
  });

  it('이동만 하는 날·늦게 도착한 날은 비어도 되고, 일정이 있어야 하는 날이 비면 문제', () => {
    assert.deepEqual(validatePlan([planDay([], { kind: 'travel' })], cond({})), []);
    assert.deepEqual(validatePlan([planDay([], { kind: 'evening' })], cond({})), []);
    assert.deepEqual(validatePlan([planDay([], { kind: 'half' })], cond({})).map((i) => i.kind), ['empty']);
  });
});

describe('3.7 낮잠 시간', () => {
  it('메모에서 낮잠 시간을 읽음(7시 전 숫자는 오후)', async () => {
    const { restWindows } = await import('./conditions');
    assert.deepEqual(restWindows(['아이 낮잠 13:00~15:00']), [{ start: 780, end: 900, label: '낮잠' }]);
    assert.deepEqual(restWindows(['아이가 1시부터 3시까지 낮잠']), [{ start: 780, end: 900, label: '낮잠' }]);
    assert.deepEqual(restWindows(['낮잠 오후 1시 30분~3시']), [{ start: 810, end: 900, label: '낮잠' }]);
    assert.deepEqual(restWindows(['첫 해외여행', '퇴근 후 출발 19:00']), []);
  });

  it('낮잠 중이면 끝난 뒤로, 걸치면 낮잠 전까지 줄이거나(30분 이상) 뒤로', () => {
    const nap = [{ start: 780, end: 900, label: '낮잠' }];
    assert.deepEqual(avoidRest(798, 60, nap), { start: 900, minutes: 60 }); // 13:18 → 15:00
    assert.deepEqual(avoidRest(720, 70, nap), { start: 720, minutes: 60 }); // 12:00~13:10 → 12:00~13:00
    assert.deepEqual(avoidRest(765, 45, nap), { start: 900, minutes: 45 }); // 12:45~13:30 → 15:00
    assert.deepEqual(avoidRest(600, 60, nap), { start: 600, minutes: 60 });
  });

  it('시간표는 낮잠 시간에 장소를 두지 않고, 검증은 겹치면 문제로', () => {
    const [A, B] = mergeCandidates([
      { place: place('a', '점심'), source: 'search', mustVisit: null, youtube: null, hoursChecked: false },
      { place: place('b', '카페', { location: { lat: 35.81, lng: 129.21 } }), source: 'search', mustVisit: null, youtube: null, hoursChecked: false },
    ]);
    const nap = [{ start: 780, end: 900, label: '낮잠' }];
    const s = schedulePlanDay({ start: '09:00', end: '21:00' }, [{ candidate: A, start: 720, minutes: 70, why: '' }, { candidate: B, start: 825, minutes: 45, why: '' }], new Map(), { byCar: true, rest: nap });
    assert.deepEqual(s.items.map((i) => [i.start, i.end]), [[720, 780], [900, 945]]);
    const d = planDay([item('p1', '점심', '12:00', '13:10'), item('p2', '카페', '13:45', '14:30')]);
    const issues = validateDay(d, cond({ notes: ['아이 낮잠 13:00~15:00'] }));
    assert.deepEqual(issues.map((i) => i.kind), ['rest', 'rest']);
    assert.match(issues[1].message, /낮잠 시간\(13:00~15:00\)과 겹침/);
    assert.deepEqual(validateDay(d, cond({})), []);
  });
});

describe('3.7 아이 동반 장소 수·빈 시간 채우기', () => {
  it('막내 4살 이하 3곳·7살 이하 4곳(식당 빼고), 넘으면 문제', () => {
    assert.equal(placeLimit(cond({})), null);
    assert.equal(placeLimit(cond({ children: [5] })), 4);
    assert.equal(placeLimit(cond({ children: [7, 3] })), 3);
    assert.equal(placeLimit(cond({ children: [10] })), null);
    const food = (id: string, t: string) => item(id, id, t, t, { place: place(id, id, { category: '식당' }) });
    const d = planDay([item('a', 'a', '09:00', '10:00'), food('l', '12:00'), item('b', 'b', '13:00', '14:00'), item('c', 'c', '15:00', '16:00'), item('e', 'e', '16:30', '17:00'), food('d', '18:00')]);
    assert.deepEqual(validateDay(d, cond({ children: [7, 3] })).map((i) => i.kind), ['too_many']); // 식당 빼고 4곳 > 3
    assert.deepEqual(validateDay(d, cond({ children: [5] })), []);
  });

  const at = (id: string, lat: number, extra: Partial<Place> = {}) => ({ place: place(id, id, { location: { lat, lng: 129.2 }, ...extra }), source: 'search' as const, mustVisit: null, youtube: null, hoursChecked: true });
  const [lunch, dinner, nearSight, nearCafe, farSight, restaurant] = mergeCandidates([
    at('lunch', 35.8, { category: '식당' }),
    at('dinner', 35.801, { category: '식당' }),
    at('near', 35.802),
    at('cafe', 35.8015, { category: '카페', openingHours: every('1600', '2200') }), // 빈 시간(13시~) 시작엔 안 엶
    at('far', 36.3),
    at('rest', 35.8005, { category: '식당' }),
  ]);
  const frame = { start: '09:00', end: '21:00', date: '2027-03-02' };
  const opts = { byCar: false, rest: [], cap: null, limits: travelLimits(cond({})) };

  it('가장 긴 빈 시간에 가까운 관광지·카페를 넣고, 식당·먼 곳·닫는 곳은 안 넣음', () => {
    const items = [{ candidate: lunch, start: 720, minutes: 60, why: '' }, { candidate: dinner, start: 1080, minutes: 70, why: '' }];
    const used = new Set([lunch, dinner].map((x) => `${x.place.provider}:${x.place.providerPlaceId}`));
    const r = fillGap(items, frame, [restaurant, farSight, nearCafe, nearSight], used, opts)!;
    assert.equal(r.added.id, nearSight.id); // 식당·먼 곳·그 시각에 안 여는 카페는 건너뜀
    assert.equal(r.items[1].candidate.id, nearSight.id);
    assert.ok(r.items[1].start >= 780 && r.items[1].minutes === 90);
    // 상한에 닿았으면 안 넣음
    assert.equal(fillGap([{ candidate: nearCafe, start: 600, minutes: 60, why: '' }, { candidate: dinner, start: 1080, minutes: 60, why: '' }], frame, [nearSight], new Set(), { ...opts, cap: 1 }), null);
    // 낮잠으로 잘린 빈 시간은 90분이 안 되면 안 채움
    const napped = fillGap([{ candidate: lunch, start: 720, minutes: 60, why: '' }, { candidate: dinner, start: 960, minutes: 60, why: '' }], { ...frame, start: '11:30' }, [nearSight], used, { ...opts, rest: [{ start: 780, end: 900, label: '낮잠' }] });
    assert.equal(napped, null);
  });

  it('빈 날은 그날 지역 후보로, 카페 옆엔 카페를 안 넣음', () => {
    const inArea = { ...nearSight, area: '황리단길' };
    const r = fillGap([], { ...frame, areas: ['황리단길'] }, [farSight, inArea], new Set(), opts)!;
    assert.equal(r.added.id, inArea.id);
    assert.equal(fillGap([], { ...frame, areas: ['다른 곳'] }, [farSight, inArea], new Set(), opts), null);
    const cafeOnly = { ...nearCafe, place: { ...nearCafe.place, openingHours: null } };
    const items = [{ candidate: { ...lunch, place: { ...lunch.place, category: '카페' as const } }, start: 720, minutes: 60, why: '' }, { candidate: dinner, start: 1080, minutes: 70, why: '' }];
    assert.equal(fillGap(items, frame, [cafeOnly], new Set(), opts), null);
  });

  it('채운 곳 설명: 영상 수·평점, 장소 종류, 앞 장소와 이어지는 말, 이동', () => {
    assert.equal(placeKind({ provider: 'kakao', category: '관광지', categoryDetail: '여행 > 관광,명소 > 오름' }), '오름');
    assert.equal(placeKind({ provider: 'google', category: '관광지', categoryDetail: 'shinto_shrine' }), '신사');
    assert.equal(placeKind({ provider: 'google', category: '관광지', categoryDetail: null }), '명소');
    const yt = { mentions: 3, videoId: 'v', timestampSeconds: null, note: null, url: '' };
    const oreum = { ...nearSight, youtube: yt, place: { ...nearSight.place, categoryDetail: '여행 > 관광,명소 > 오름' } };
    assert.equal(fillWhy(oreum, { prev: lunch, next: dinner, start: 800, rest: [], byCar: false }), '영상 3개에 나온 오름, 식사 뒤 걸어서 4분');
    const shrine = { ...farSight, place: { ...farSight.place, provider: 'google' as const, categoryDetail: 'shinto_shrine', rating: 4.6 } };
    assert.match(fillWhy(shrine, { prev: nearCafe, next: null, start: 905, rest: [{ start: 780, end: 900, label: '낮잠' }], byCar: true }), /^평점 4\.6 신사, 낮잠 뒤 \d+(\.\d)?km$/);
    assert.equal(fillWhy({ ...nearSight, area: '황리단길' }, { prev: null, next: null, start: 540, rest: [], byCar: false }), '황리단길 명소, 그날 지역 안');
  });

  it('놀이공원·수족관은 최소 머무는 시간이 다 들어갈 때만 채움', () => {
    assert.equal(minStayMin({ provider: 'google', categoryDetail: 'amusement_center' }), 240); // 정글리아·USJ
    assert.equal(minStayMin({ provider: 'google', categoryDetail: 'aquarium' }), 120);
    assert.equal(minStayMin({ provider: 'kakao', categoryDetail: '여행 > 관광,명소 > 테마파크' }), 120);
    assert.equal(minStayMin({ provider: 'google', categoryDetail: 'shinto_shrine' }), null);
    const park = { ...nearSight, place: { ...nearSight.place, provider: 'google' as const, categoryDetail: 'amusement_center' } };
    const items = (dinnerAt: number) => [{ candidate: lunch, start: 720, minutes: 60, why: '' }, { candidate: dinner, start: dinnerAt, minutes: 70, why: '' }];
    const used = new Set([lunch, dinner].map((x) => `${x.place.provider}:${x.place.providerPlaceId}`));
    const short = { ...frame, start: '11:30' };
    assert.equal(fillGap(items(960), short, [park], used, opts), null); // 13:00~16:00 → 4시간 안 됨
    const long = fillGap(items(1140), short, [park], used, opts)!; // 13:00~19:00
    assert.ok(long.items[1].minutes >= 240);
  });

  it('영업시간: 머무는 동안 열려 있어야 함', () => {
    assert.equal(openFor(every('1000', '1500'), 2, 600, 60), true);
    assert.equal(openFor(every('1000', '1500'), 2, 870, 60), false);
    assert.equal(openFor(every('1000', '1500', [2]), 2, 600, 60), false);
  });
});

describe('3.5 영업시간에 맞춘 시간표', () => {
  it('곧 열면(60분 안) 여는 시각까지 기다리고, 닫기 전에 나오게 줄임', () => {
    const h = every('1000', '1800');
    assert.deepEqual(fitOpening(h, 1, 9 * 60 + 20, 90), { start: 600, minutes: 90 });
    assert.equal(fitOpening(h, 1, 8 * 60, 90), null); // 2시간 기다려야 하면 다시 짜기에 맡김
    assert.deepEqual(fitOpening(h, 1, 17 * 60, 90), { start: 1020, minutes: 60 });
    assert.equal(fitOpening(h, 1, 17 * 60 + 40, 90), null); // 20분밖에 안 남으면 못 맞춤
    assert.equal(fitOpening(every('1000', '1800', [1]), 1, 600, 60), null); // 쉬는 날은 그대로(검증이 잡음)
    assert.equal(fitOpening(h, 1, 11 * 60, 60), null); // 이미 맞음
  });

  it('브레이크 타임 뒤 다시 열면 그 시각으로', () => {
    const h: OpeningHours = { periods: [{ day: 1, open: '1100', close: '1500' }, { day: 1, open: '1700', close: '2100' }], source: 'tour_api' };
    assert.deepEqual(fitOpening(h, 1, 16 * 60 + 10, 60), { start: 1020, minutes: 60 });
  });

  it('schedulePlanDay가 날짜를 받으면 여는 시각까지 미룸', () => {
    const [c] = mergeCandidates([{ place: place('1', '박물관', { openingHours: every('1000', '1800') }), source: 'search', mustVisit: null, youtube: null, hoursChecked: true }]);
    const s = schedulePlanDay({ start: '09:00', end: '21:00', date: '2027-03-02' }, [{ candidate: c, start: 9 * 60 + 30, minutes: 90, why: '' }], new Map(), { byCar: false });
    assert.equal(s.items[0].start, 600);
  });
});

describe('3.5 택시·차량 경로', () => {
  it('해외 대중교통이 60분 넘거나, 30분 이상인데 차량의 2배 이상이면 택시·그랩', () => {
    assert.equal(preferTaxi(107 * 60, 58 * 60), true); // 다낭 → 호이안 버스 1시간 47분, 차 58분
    assert.equal(preferTaxi(36 * 60, 20 * 60), false); // 시내 → 오행산 버스 36분, 차 20분
    assert.equal(preferTaxi(40 * 60, 19 * 60), true);
    assert.equal(preferTaxi(25 * 60, 5 * 60), false); // 30분 안은 그대로
    assert.equal(preferTaxi(70 * 60, null), false); // 차량 경로가 없으면 그대로
    // 예산이 빠듯하면 60분 안은 느려도 대중교통, 60분 넘으면 택시(3.7 검수 11번)
    assert.equal(preferTaxi(40 * 60, 19 * 60, true), false);
    assert.equal(preferTaxi(107 * 60, 58 * 60, true), true);
    assert.ok(thriftyTrip({ budget: { perPerson: 600_000, scope: 'all', none: false }, nights: 3 })); // 타이베이 혼자 60만 원 3박
    assert.ok(!thriftyTrip({ budget: { perPerson: 700_000, scope: 'all', none: false }, nights: 2 })); // 도쿄 70만 원 2박
    assert.ok(!thriftyTrip({ budget: null, nights: 3 }));
  });

  it('택시 요금 추정: 다낭 그랩 31.6km ≈ 41만 동, 파리 최저 요금', () => {
    assert.deepEqual(taxiFare('VN', 31_600), { amount: 414_000, currency: 'VND' });
    assert.deepEqual(taxiFare('FR', 1_000), { amount: 8, currency: 'EUR' });
    assert.equal(taxiFare('XX', 1000), null);
    const drive: RouteLeg = { mode: 'drive', durationSec: 3000, distanceM: 10_000, steps: [], source: 'google' };
    assert.equal(withTaxiFare(drive, 'TW').fare?.estimated, true);
    assert.equal(withTaxiFare({ ...drive, mode: 'transit' }, 'TW').fare, undefined);
  });

  it('카카오모빌리티 응답 → 차량 구간(택시면 택시 요금, 렌터카면 통행료)', () => {
    const r = { routes: [{ result_code: 0, summary: { distance: 18_581, duration: 1809, fare: { taxi: 18_200, toll: 0 } } }] };
    const taxi = parseKakaoCar(r, { taxi: true });
    assert.equal(taxi.mode, 'drive');
    assert.equal(taxi.durationSec, 1809);
    assert.deepEqual(taxi.fare, { amount: 18_200, currency: 'KRW' });
    assert.equal(parseKakaoCar(r, { taxi: false }).fare, null);
    assert.throws(() => parseKakaoCar({ routes: [{ result_code: 104 }] }, { taxi: true }));
  });
});

describe('3.5 예산 추정', () => {
  const busan = (p: Partial<TripConditions> = {}) =>
    cond({
      destination: { city: '부산', country: 'KR', isDomestic: true },
      travelers: 3,
      adults: 3,
      nights: 2,
      intercityMode: 'ktx',
      budget: { perPerson: 400_000, scope: 'all', none: false },
      lodging: { booked: false, area: '서면', style: '호텔' },
      ...p,
    });
  const days = [
    planDay([item('p1', '돼지국밥', '12:00', '13:00', { place: place('1', '돼지국밥', { category: '식당' }), legToNext: { ...leg(20), fare: { amount: 1550, currency: 'KRW' } } }), item('p2', '부산시립미술관', '13:30', '15:00')]),
  ];

  it('KTX 왕복이 "예상"으로, 숙소·식비는 "추정"으로 들어가고 합계가 예산과 비교됨', () => {
    const b = estimateBudget(busan(), days, null)!;
    const ktx = b.lines.find((l) => l.key === 'intercity')!;
    assert.equal(ktx.perPersonKrw, 54_400 * 2);
    assert.equal(ktx.estimated, false);
    assert.equal(b.lines.find((l) => l.key === 'lodging')!.estimated, true);
    assert.equal(b.lines.find((l) => l.key === 'entrance')!.perPersonKrw, 5_000); // 미술관 1곳
    assert.equal(b.totalKrw, b.lines.filter((l) => l.counted).reduce((s, l) => s + l.perPersonKrw, 0));
    assert.equal(b.overKrw, 0);
    assert.deepEqual(b.tips, []);
  });

  it('예산을 넘으면 넘은 금액과 줄일 방법(하나 이상)', () => {
    const b = estimateBudget(busan({ budget: { perPerson: 150_000, scope: 'all', none: false } }), days, null)!;
    assert.ok(b.overKrw > 0);
    assert.ok(b.tips.length >= 1);
  });

  it('항공권 있음·숙소 예약함은 빠지고, 항공 제외 예산이면 항공은 비교에서 뺌', () => {
    const osaka = cond({ destination: { city: '오사카', country: 'JP', isDomestic: false }, nights: 3, flight: 'have', lodging: { booked: true, area: '난바', style: null }, budget: { perPerson: 1_000_000, scope: 'excl_flight_lodging', none: false } });
    const b = estimateBudget(osaka, days, null, { rates: { JPY: { krw: 9, date: '2026-12-14' } } })!;
    assert.equal(b.lines.find((l) => l.key === 'flight')!.excluded, '항공권 있음');
    assert.equal(b.lines.find((l) => l.key === 'lodging')!.excluded, '이미 예약함');
    assert.equal(b.lines.find((l) => l.key === 'food')!.local?.currency, 'JPY');
    assert.deepEqual(b.rate, { currency: 'JPY', krw: 9, date: '2026-12-14', fallback: false });
    const tokyo = cond({ destination: { city: '도쿄', country: 'JP', isDomestic: false }, nights: 2, flight: 'need', budget: { perPerson: 700_000, scope: 'excl_flight', none: false } });
    const t = estimateBudget(tokyo, days, null)!;
    assert.equal(t.lines.find((l) => l.key === 'flight')!.counted, false);
    assert.equal(t.rate?.fallback, true);
  });

  it('칩 답 "가성비 호텔"은 0.75배로 계산하고, 넘을 때 "가성비 호텔로 바꾸면" 팁을 내지 않음(3.7 검수 8번)', () => {
    const tight = { budget: { perPerson: 150_000, scope: 'all' as const, none: false } };
    const hotel = estimateBudget(busan(tight), days, null)!;
    const cheap = estimateBudget(busan({ ...tight, lodging: { booked: false, area: '서면', style: '가성비 호텔' } }), days, null)!;
    const room = (b: typeof hotel) => b.lines.find((l) => l.key === 'lodging')!.perPersonKrw;
    assert.ok(Math.abs(room(cheap) - room(hotel) * 0.75) <= 10);
    assert.ok(!cheap.tips.some((t) => t.includes('가성비 호텔로')));
    assert.ok(hotel.tips.some((t) => t.includes('가성비 호텔로')));
  });

  it('실제 가격(일행 전체)을 넣으면 1인으로 나눠 합계에 반영하고 "추정"을 떼며, 결과에 남김(4.4)', () => {
    const base = estimateBudget(busan(), days, null)!;
    const b = estimateBudget(busan(), days, null, { override: { lodging: 450_000 } })!;
    const lodging = b.lines.find((l) => l.key === 'lodging')!;
    assert.equal(lodging.perPersonKrw, 150_000); // 3명
    assert.equal(lodging.estimated, false);
    assert.match(lodging.note, /3명 합계/);
    const before = base.lines.find((l) => l.key === 'lodging')!.perPersonKrw;
    assert.equal(b.totalKrw, base.totalKrw - before + 150_000);
    assert.deepEqual(b.override, { lodging: 450_000 });
    assert.equal(base.override, undefined);
  });

  it('실제 가격: 빠진 항목·모르는 항목·잘못된 값은 버리고, 넣은 항목은 줄일 방법에서 뺌', () => {
    const booked = busan({ lodging: { booked: true, area: '서면', style: '호텔' } });
    const b = estimateBudget(booked, days, null, { override: { lodging: 300_000, food: 1, intercity: -5 } as never })!;
    assert.equal(b.lines.find((l) => l.key === 'lodging')!.perPersonKrw, 0);
    assert.equal(b.override, undefined);
    const tight = busan({ budget: { perPerson: 150_000, scope: 'all', none: false } });
    const fixed = estimateBudget(tight, days, null, { override: { lodging: 900_000 } })!;
    assert.ok(fixed.overKrw > 0);
    assert.ok(!fixed.tips.some((t) => t.includes('숙소')));
  });

  it('택시는 차 한 대 요금을 탄 사람 수로 나눔', () => {
    const danang = cond({ destination: { city: '다낭', country: 'VN', isDomestic: false }, travelers: 2, adults: 2, nights: 3, localTransport: 'taxi' });
    const taxiLeg: PlanLeg = { mode: 'drive', durationMin: 53, distanceM: 31_600, line: '택시·그랩', fare: { amount: 434_000, currency: 'VND', estimated: true }, source: 'google', mapUrl: null };
    const b = estimateBudget(danang, [planDay([item('p1', 'a', '09:00', '10:00', { legToNext: taxiLeg }), item('p2', 'b', '11:00', '12:00')])], null, { rates: { VND: { krw: 0.055, date: null } } })!;
    const local = b.lines.find((l) => l.key === 'local')!;
    // 택시 434,000동 ÷ 2명 = 217,000동 + 공항 왕복 300,000동 = 517,000동
    assert.equal(local.local?.amount, 517_000);
  });
});

describe('3.5 이동이 길 때 뺄 곳', () => {
  const at = (id: string, lat: number, lng: number, legMin: number | null, extra: Partial<PlanItem> = {}) =>
    item(id, id, '10:00', '11:00', { place: place(id, id, { location: { lat, lng } }), legToNext: legMin == null ? null : leg(legMin), ...extra });

  it('가까운 곳들 사이에 끼어 앞뒤 이동을 늘리는 곳을 고름(꼭 갈 곳은 안 뺌)', () => {
    const items = [at('a', 16.06, 108.24, 7), at('b', 16.065, 108.245, 34), at('far', 16.12, 108.3, 81), at('c', 16.04, 108.22, 10), at('d', 16.045, 108.225, null)];
    assert.equal(travelOutlier(items, true)?.candidateId, 'far');
    const must = items.map((x) => (x.candidateId === 'far' ? { ...x, mustVisit: '선짜' } : x));
    assert.notEqual(travelOutlier(must, true)?.candidateId, 'far');
    // 수정 때 사용자가 넣어 달라고 한 곳(pinned)도 안 빼고 다른 곳을 뺌
    const far = items.find((x) => x.candidateId === 'far')!;
    const picked = travelOutlier(items, true, new Set([`${far.place.provider}:${far.place.providerPlaceId}`]));
    assert.ok(picked && picked.candidateId !== 'far');
  });

  it('영상에 많이 나온 곳은 다른 곳을 먼저 뺌', () => {
    const yt = { mentions: 19, videoId: 'v', timestampSeconds: null, note: null, url: 'https://youtu.be/v' };
    const items = [at('a', 16.06, 108.24, 7), at('b', 16.065, 108.245, 34), at('far', 16.12, 108.3, 81, { youtube: yt }), at('c', 16.04, 108.22, 10), at('d', 16.045, 108.225, null)];
    const pick = travelOutlier(items, true);
    assert.ok(pick && pick.candidateId !== 'far');
  });

  it('대표 장소(구글 리뷰 1만 개 이상)는 안 고르고, 다 대표 장소면 null', () => {
    const famous = (x: PlanItem) => ({ ...x, place: { ...x.place, ratingCount: 40_000 } });
    const items = [at('a', 16.06, 108.24, 30), at('far', 16.12, 108.3, 81), at('c', 16.061, 108.241, null)];
    assert.equal(travelOutlier(items, true)?.candidateId, 'far');
    const pick = travelOutlier(items.map((x) => (x.candidateId === 'far' ? famous(x) : x)), true);
    assert.ok(pick && pick.candidateId !== 'far');
    assert.equal(travelOutlier(items.map(famous), true), null);
  });

  it('두 곳 이하면 빼지 않음', () => {
    assert.equal(travelOutlier([at('a', 16, 108, 90), at('b', 17, 109, null)], true), null);
  });
});

describe('3.5 실제 가격(구글 가격대·관광공사 입장료)', () => {
  it('TourAPI 입장료 글 → 어른 1명 금액(2026-12-14 실제 응답)', () => {
    assert.equal(parseTourFee('무료'), 0);
    assert.equal(parseTourFee('무료 (상설전시관, 어린이박물관, 특별전시)※ 유료 전시는 홈페이지 참고'), 0);
    assert.equal(parseTourFee('[개인]<br>- 어른 3,000원<br>- 군인·청소년 2,000원<br>- 어린이(7세~12세) 1,000원'), 3000);
    assert.equal(parseTourFee('[대릉원]\n- 무료\n[천마총(개인)]\n- 성인 3,000원'), 0);
    assert.equal(parseTourFee('- 대인(14세 이상) 32,000원- 소인(36개월~초등학생) 27,500원- 경로 21,000원'), 32000);
    assert.equal(parseTourFee('2,000원'), 2000);
    assert.equal(parseTourFee('A코스 10,000원 / B코스 15,000원'), null); // 누구 값인지 모름
    assert.equal(parseTourFee(''), null);
  });

  it('구글 priceRange → 최소·최대(없으면 "이상")', () => {
    assert.deepEqual(googlePriceRange({ startPrice: { currencyCode: 'JPY', units: '1000' }, endPrice: { currencyCode: 'JPY', units: '2000' } }), { min: 1000, max: 2000, currency: 'JPY' });
    assert.deepEqual(googlePriceRange({ startPrice: { currencyCode: 'EUR', units: '30' } }), { min: 30, max: null, currency: 'EUR' });
    assert.equal(googlePriceRange(undefined), null);
  });

  it('식비는 가격대 가운데 값, 입장료는 관광공사 금액을 먼저 씀', () => {
    const tokyo = cond({ destination: { city: '도쿄', country: 'JP', isDomestic: false }, nights: 0, travelers: 1, adults: 1 });
    const ramen = item('p1', '라멘', '12:00', '13:00', { place: place('1', '라멘', { category: '식당', priceRange: { min: 1000, max: 2000, currency: 'JPY' } }) });
    const b = estimateBudget(tokyo, [planDay([ramen])], null, { rates: { JPY: { krw: 10, date: null } } })!;
    assert.equal(b.lines.find((l) => l.key === 'food')!.perPersonKrw, 15_000);
    const gyeongju = cond({ nights: 0 });
    const sights = [
      item('p1', '동궁과 월지', '19:00', '20:00', { place: place('1', '동궁과 월지', { entranceFee: { amount: 3000, currency: 'KRW', text: '어른 3,000원' } }) }),
      item('p2', '국립경주박물관', '10:00', '11:00', { place: place('2', '국립경주박물관', { entranceFee: { amount: 0, currency: 'KRW', text: '무료' } }) }),
    ];
    const e = estimateBudget(gyeongju, [planDay(sights)], null)!.lines.find((l) => l.key === 'entrance')!;
    assert.equal(e.perPersonKrw, 3000); // 박물관은 이름상 유료로 보이지만 관광공사 값이 무료
    assert.equal(e.estimated, false);
  });
});

describe('3.7 검수 5번: 공항·역·숙소 기준점', () => {
  const at = (kind: PlanAnchor['kind'], name: string): PlanAnchor => ({ kind, name, location: { lat: 33.5, lng: 126.5 } });
  const anchors = { arrive: at('arrive', '제주국제공항'), depart: at('depart', '제주국제공항'), lodging: at('lodging', '숙소(애월)') };
  const f = (day: number, kind: PlanDay['kind'], note = '') => ({ day, kind, note });

  it('첫날은 도착 공항, 마지막 날은 출발 공항, 나머지는 숙소에서 시작·끝', () => {
    const m = dayAnchors([f(1, 'half'), f(2, 'full'), f(3, 'half')], anchors);
    assert.equal(m.get(1)?.start?.kind, 'arrive');
    assert.equal(m.get(1)?.end?.kind, 'lodging');
    assert.equal(m.get(2)?.start?.kind, 'lodging');
    assert.equal(m.get(3)?.end?.kind, 'depart');
  });

  it('밤 비행기: 이동만인 첫날·마지막 날은 없고, 다음 날은 숙소에서, "밤에 공항으로" 날은 공항에서 끝', () => {
    const m = dayAnchors([f(1, 'travel'), f(2, 'full', '(새벽 도착)'), f(3, 'full', '(밤에 공항으로)'), f(4, 'travel')], anchors);
    assert.equal(m.has(1), false);
    assert.equal(m.get(2)?.start?.kind, 'lodging');
    assert.equal(m.get(3)?.end?.kind, 'depart');
    assert.equal(m.has(4), false);
  });

  it('공항·역을 못 찾으면 숙소로, 둘 다 없으면 null', () => {
    const m = dayAnchors([f(1, 'half'), f(2, 'half')], { arrive: null, depart: null, lodging: anchors.lodging });
    assert.equal(m.get(1)?.start?.kind, 'lodging');
    const none = dayAnchors([f(1, 'half')], { arrive: null, depart: null, lodging: null });
    assert.equal(none.get(1)?.start, null);
  });

  it('공항·역 종류와 이동 몫: 국제선 도착 30·출발 60분, 자가용은 없음', () => {
    const c = cond({ destination: { city: '오사카', country: 'JP', isDomestic: false } });
    assert.equal(gatewayOf(c).kind, 'airport');
    assert.deepEqual(gatewayOf(c).allow, { arrive: 30, depart: 60 });
  });

  it('먼 거리 대략값은 전철·고속도로 속도로: 난바 → 교토 기온 1시간 30분 안, 온나손 → 츄라우미 차로 1시간 안', () => {
    const kyoto = Math.round(estimatedTransitLeg({ lat: 34.6655, lng: 135.5013 }, { lat: 35.0037, lng: 135.7788 }).durationSec / 60);
    assert.ok(kyoto >= 60 && kyoto <= 90, String(kyoto));
    const city = Math.round(estimatedTransitLeg({ lat: 34.6655, lng: 135.5013 }, { lat: 34.6873, lng: 135.5262 }).durationSec / 60);
    assert.ok(city <= 25, String(city)); // 시내는 그대로(약 3km)
    const drive = Math.round(roughLeg({ lat: 26.4905, lng: 127.8456 }, { lat: 26.6944, lng: 127.8779 }, true).durationSec / 60);
    assert.ok(drive <= 60, String(drive));
  });

  it('숙소에서 첫·마지막 장소가 60분 넘으면 anchor_far(숙소 지역 위치 알림)', () => {
    const d = planDay([item('a', '성산일출봉', '10:00', '11:00'), item('b', '섭지코지', '12:00', '13:00')], {
      fromAnchor: { kind: 'lodging', name: '숙소(애월)', leg: leg(75, 'drive') },
      toAnchor: { kind: 'lodging', name: '숙소(애월)', leg: leg(50, 'drive') },
    });
    const issues = validateDay(d, cond({}));
    assert.deepEqual(issues.map((i) => i.kind), ['anchor_far']);
    assert.match(issues[0].message, /성산일출봉 약 75분/);
    // 공항 구간은 시간표가 맞추므로 알리지 않음
    const gw = planDay([item('a', '성산일출봉', '10:00', '11:00')], { fromAnchor: { kind: 'arrive', name: '제주국제공항', leg: leg(80, 'drive') } });
    assert.deepEqual(validateDay(gw, cond({})), []);
  });
});

describe('3.7 검수 6번: 먹는 곳 상한', () => {
  const food = (id: string, cat: '식당' | '카페', start: string, extra: Partial<PlanItem> = {}) =>
    item(id, `${cat}${id}`, start, start, { place: place(id, `${cat}${id}`, { category: cat }), ...extra });
  const sight = (id: string, start: string) => item(id, `명소${id}`, start, start);

  it('식당 하루 3곳·카페 2곳, 반나절은 2·1곳, 먹는 곳 3곳 연속은 문제', () => {
    const ok = [sight('a', '09:00'), food('b', '식당', '12:00'), sight('c', '14:00'), food('d', '카페', '15:30'), sight('e', '16:30'), food('f', '식당', '18:30')];
    assert.deepEqual(mealProblems(ok, 'full'), []);
    assert.equal(mealProblems(ok, 'half').length, 0);
    const many = [food('a', '식당', '11:30'), sight('b', '13:00'), food('c', '식당', '15:00'), sight('d', '16:00'), food('e', '식당', '18:00'), sight('f', '19:30'), food('g', '식당', '21:00')];
    assert.match(mealProblems(many, 'full').join(), /식당 4곳\(하루 3곳까지\)/);
    const run = [sight('a', '10:00'), food('b', '식당', '12:00'), food('c', '카페', '13:30'), food('d', '식당', '14:30')];
    assert.match(mealProblems(run, 'full').join(), /3곳 연속/);
    const cafes = [sight('a', '10:00'), food('b', '카페', '11:00'), sight('c', '12:00'), food('d', '카페', '13:00')];
    assert.match(mealProblems(cafes, 'half').join(), /카페 2곳\(반나절 1곳까지\)/);
  });

  it('validateDay가 meals로 알림', () => {
    const d = planDay([sight('a', '10:00'), food('b', '식당', '12:00'), food('c', '카페', '13:30'), food('d', '식당', '14:30')]);
    assert.deepEqual(validateDay(d, cond({})).map((i) => i.kind), ['meals']);
  });

  it('뺄 곳: 식사 시간대 밖 식당 → 연속 줄의 카페부터, 꼭 갈 곳은 남김', () => {
    const many = [food('a', '식당', '11:30'), sight('b', '13:00'), food('c', '식당', '15:00'), sight('d', '16:00'), food('e', '식당', '18:00'), sight('f', '19:30'), food('g', '식당', '21:00')];
    assert.deepEqual(mealExtras(many, 'full', () => false).map((i) => i.candidateId), ['c']);
    const run = [sight('a', '10:00'), food('b', '식당', '12:00'), food('c', '카페', '13:30'), food('d', '식당', '14:30')];
    assert.deepEqual(mealExtras(run, 'full', () => false).map((i) => i.candidateId), ['c']);
    assert.deepEqual(mealExtras(run, 'full', (it) => it.candidateId === 'c').map((i) => i.candidateId), ['d']);
    assert.deepEqual(mealExtras(run, 'full', () => true), []);
  });
});

describe('3.7 검수 6번 뒤: 같은 메뉴는 여행에 한 번', () => {
  const r = (id: string, name: string, extra: Partial<Place> = {}) => place(id, name, { category: '식당', ...extra });

  it('이름·카카오 분류·구글 primaryType에서 대표 메뉴를 찾고, 넓은 분류·식당 아닌 곳은 null', () => {
    assert.equal(menuKey(r('a', '규카츠 모토무라 난바점')), '규카츠');
    assert.equal(menuKey(r('b', '교토 카츠규', { categoryDetail: '음식점 > 일식' })), null);
    assert.equal(menuKey(r('c', '돈사돈', { categoryDetail: '음식점 > 한식 > 육류,고기 > 흑돼지' })), '흑돼지');
    assert.equal(menuKey(r('d', 'Ichiran', { provider: 'google', categoryDetail: 'ramen_restaurant' })), '라멘');
    assert.equal(menuKey(r('e', 'Pho Bat Dan', { provider: 'google', categoryDetail: 'vietnamese_restaurant' })), '쌀국수');
    assert.equal(menuKey(r('f', 'Phong Nha', { provider: 'google', categoryDetail: 'vietnamese_restaurant' })), null);
    assert.equal(menuKey(place('g', '라멘 박물관')), null); // 관광지
  });

  it('두 번째부터 menu 문제(다른 날·다른 가게라도)', () => {
    const food = (id: string, name: string, t: string) => item(id, name, t, t, { place: r(id, name) });
    const d1 = planDay([food('a', '규카츠 모토무라', '12:00'), food('b', '이치란 라멘', '18:00')]);
    const d2 = { ...planDay([food('c', '교토 규카츠집', '12:00'), food('d', '스시 잔마이', '18:00')]), day: 2 };
    const out = menuRepeats([d2, d1]);
    assert.deepEqual(out.map((i) => [i.kind, i.day, i.candidateIds[0]]), [['menu', 2, 'c']]);
    assert.match(out[0].message, /규카츠가 1일차 규카츠 모토무라과 겹침/);
    assert.ok(validatePlan([d1, d2], cond({})).some((i) => i.kind === 'menu'));
  });

  it('바꿀 곳: 같은 시각에 여는 가까운 다른 메뉴 식당, 같은 메뉴·먼 곳·닫는 곳은 건너뜀', () => {
    const at = (id: string, name: string, lat: number, extra: Partial<Place> = {}) => ({ place: r(id, name, { location: { lat, lng: 129.2 }, ...extra }), source: 'search' as const, mustVisit: null, youtube: null, hoursChecked: true });
    const [sight, katsu, sameMenu, far, closed, good] = mergeCandidates([
      { ...at('s', '명소', 35.8), place: place('s', '명소') },
      at('k', '규카츠 A', 35.801),
      at('k2', '규카츠 B', 35.8012),
      at('far', '스시 먼 곳', 36.3),
      at('cl', '라멘 닫는 곳', 35.8013, { openingHours: every('0600', '1000') }),
      at('ok', '오코노미야키 집', 35.8014),
    ]);
    const items = [{ candidate: sight, start: 600, minutes: 60, why: '' }, { candidate: katsu, start: 720, minutes: 60, why: '' }];
    const used = new Set([sight, katsu].map((x) => `${x.place.provider}:${x.place.providerPlaceId}`));
    const sw = menuSwap(items, 1, '2027-03-01', [sameMenu, far, closed, good], used, new Set(['규카츠']), { byCar: false, rest: [] })!;
    assert.equal(sw.added.id, good.id);
    assert.equal(sw.items[1].candidate.id, good.id);
    assert.equal(sw.items[1].start, 720);
    assert.match(sw.items[1].why, /오코노미야키/);
    assert.equal(menuSwap(items, 1, '2027-03-01', [sameMenu, far, closed], used, new Set(['규카츠']), { byCar: false, rest: [] }), null);
  });
});

describe('3.7 검수 7번: 시간대·고른 이유', () => {
  it('밤에 가는 곳: 야시장·등불 배·바는 17시 전이면 night 문제', () => {
    assert.ok(nightOnly(place('a', '호이안 야시장')));
    assert.ok(nightOnly(place('b', 'Old Town Lantern Boats', { provider: 'google' })));
    assert.ok(nightOnly(place('c', 'Sky36', { provider: 'google', categoryDetail: 'bar' })));
    assert.ok(!nightOnly(place('d', 'Barcelona Cafe', { provider: 'google' })));
    assert.ok(!nightOnly(place('e', '드래곤 브리지')));
    const d = planDay([item('a', '호이안 야시장', '10:45', '12:15', { place: place('a', '호이안 야시장') }), item('b', '스린 야시장', '18:00', '19:30', { place: place('b', '스린 야시장') })]);
    assert.deepEqual(validateDay(d, cond({})).map((i) => [i.kind, i.candidateIds[0]]), [['night', 'a']]);
  });

  it('낮에 들어간 밤에 가는 곳은 맨 뒤 18시로, 그날이 일찍 끝나면 뺌(꼭 갈 곳은 남김)', () => {
    const [market, temple, food] = mergeCandidates([
      { place: place('m', '호이안 야시장'), source: 'search', mustVisit: null, youtube: null, hoursChecked: false },
      { place: place('t', '사원'), source: 'search', mustVisit: null, youtube: null, hoursChecked: false },
      { place: place('f', '식당', { category: '식당' }), source: 'search', mustVisit: null, youtube: null, hoursChecked: false },
    ]);
    const items = [{ candidate: market, start: 645, minutes: 90, why: '' }, { candidate: temple, start: 780, minutes: 60, why: '' }, { candidate: food, start: 1080, minutes: 60, why: '' }];
    const r = nightToEvening(items, 1320);
    assert.deepEqual(r.items.map((i) => [i.candidate.id, i.start]), [[temple.id, 780], [food.id, 1080], [market.id, 1080]]);
    assert.equal(r.moved.length, 1);
    const early = nightToEvening(items, 1050);
    assert.deepEqual(early.items.map((i) => i.candidate.id), [temple.id, food.id]);
    assert.equal(early.dropped.length, 1);
    const must = nightToEvening([{ ...items[0], candidate: { ...market, mustVisit: '호이안 야시장' } }, items[1]], 1050);
    assert.equal(must.items.length, 2);
  });

  it('지역 중심: 이름이 같은 꼭 갈 곳이 3km 넘게 떨어졌으면 그 위치로, 먼 검색 결과엔 지역 이름을 안 붙임', () => {
    const bana = { lat: 15.995, lng: 107.996 };
    const city = { lat: 16.06, lng: 108.22 };
    const centers = placeAreaCenters([{ area: '바나힐', center: city }, { area: '미케 비치', center: city }], [{ place: place('b', '바나 힐', { location: bana }), mustVisit: '바나힐' }]);
    assert.deepEqual(centers[0].center, bana);
    assert.deepEqual(centers[1].center, city);
    const [cityFood, banaFood] = mergeCandidates([
      { place: place('x', '시내 식당', { category: '식당', location: city }), source: 'search', mustVisit: null, youtube: null, hoursChecked: false, area: '바나힐' },
      { place: place('y', '산 위 식당', { category: '식당', location: { lat: 15.996, lng: 107.997 } }), source: 'search', mustVisit: null, youtube: null, hoursChecked: false, area: '바나힐' },
    ], centers.slice(0, 1));
    assert.equal(cityFood.area, null);
    assert.equal(banaFood.area, '바나힐');
  });

  it('고른 이유: 같은 날 다른 곳 근처라는 말이 3km 넘게 틀리면 뗌', () => {
    const bana = place('b', '바나 힐', { location: { lat: 15.995, lng: 107.996 } });
    const far = place('f', 'Ăn Thôi', { location: { lat: 16.06, lng: 108.22 } });
    const near = place('n', '골든 브릿지', { location: { lat: 15.996, lng: 107.997 } });
    const day = [bana, far, near, { name: 'Danang International Airport', location: { lat: 16.05, lng: 108.2 } }];
    assert.equal(fixNearClaim({ why: '공항에서 가까운 대형 수족관', place: near }, [...day.slice(0, 3), { name: '간사이 국제공항', location: { lat: 34.43, lng: 135.23 } }]), '대형 수족관');
    assert.equal(fixNearClaim({ why: '바나힐 근처 평점 높은 베트남 식당', place: far }, day), '평점 높은 베트남 식당');
    // 방향을 말하는 "쪽으로"는 그대로(앞만 잘려 "으로 가는 길"이 되던 문제)
    assert.equal(fixNearClaim({ why: '바나힐 쪽으로 가는 길에 있어 들르기 좋아요', place: far }, day), '바나힐 쪽으로 가는 길에 있어 들르기 좋아요');
    assert.equal(fixNearClaim({ why: '바나힐 지역 평점 높은 사원', place: far }, day), '평점 높은 사원');
    assert.equal(fixNearClaim({ why: '바나힐 근처 포토 스폿', place: near }, day), '바나힐 근처 포토 스폿');
    assert.equal(fixNearClaim({ why: '바다 앞 카페', place: far }, day), '바다 앞 카페');
  });
});

describe('3.7 검수 9번: AI 문구', () => {
  it('자리표시 글: placeholder·TBD·빈칸·영어 문장은 다시 씀, 한국어 이유는 그대로', () => {
    for (const w of ['placeholder', 'Placeholder text', 'TBD', '', ' ', '-', 'N/A', 'Famous castle in Naha']) assert.ok(placeholderWhy(w), w);
    for (const w of ['꼭 가고 싶다고 하신 곳', '평점 4.6 신사, 식사 뒤 2.4km', '류큐 왕국의 성', 'DFS 면세점 쇼핑']) assert.ok(!placeholderWhy(w), w);
  });

  it('지역 이름의 로마자 소문자 낱말은 첫 글자를 대문자로', () => {
    assert.equal(tidyArea('motobu'), 'Motobu');
    assert.equal(tidyArea('latin 지구'), 'Latin 지구');
    assert.equal(tidyArea(' 모토부 '), '모토부');
    assert.equal(tidyArea('MRT 타이베이역'), 'MRT 타이베이역');
  });
});

describe('3.7 검수 11번: 야외 장소는 "방문 전 확인" 없이', () => {
  it('해변·공원·거리·마을은 야외, 시장·박물관·식당은 아님', () => {
    for (const n of ['광안리해수욕장', '용두산공원', '전포카페거리', '흰여울문화마을', '서면포장마차거리']) assert.ok(openAir(place(n, n)), n);
    assert.ok(openAir(place('x', '새별', { categoryDetail: '여행 > 관광,명소 > 오름' })));
    assert.ok(openAir(place('g', 'My Khe Beach', { provider: 'google', categoryDetail: 'beach' })));
    for (const n of ['부평깡통시장', '국립경주박물관', '해운대 전망대']) assert.ok(!openAir(place(n, n)), n);
    assert.ok(!openAir(place('r', '해변 식당 거리', { category: '식당' })));
  });
});

describe('3.7 검수 11번: 처음 해외여행 공항 안내', () => {
  it('메모에 첫 해외여행이 있으면 공항 구간 수단·시간과 교통카드로 안내', () => {
    assert.ok(firstTrip(['첫 해외여행']));
    assert.ok(firstTrip(['해외여행 처음']));
    assert.ok(!firstTrip(['아이 낮잠 13:00~15:00']));
    const mrt: PlanLeg = { ...leg(50), line: 'Airport MRT' };
    assert.equal(firstTripTip(mrt, 'TW'), '처음이면 공항에서 유심·eSIM과 환전을 먼저 챙기고, 이지카드를 사서 Airport MRT 타고 첫 장소까지 약 50분이에요.');
    assert.match(firstTripTip({ ...leg(40, 'drive'), line: '택시·그랩' }, 'VN'), /택시·그랩 타고 첫 장소까지 약 40분/);
  });
});

describe('O4 검수: 빼면 빈 날이 되는 영업시간 밖 장소는 바꿈', () => {
  const ai: ChatAi = { provider: 'claude', model: 'unused', apiKey: '', ready: true };
  const r = (id: string, name: string, lat: number, extra: Partial<Place> = {}) => ({ place: place(id, name, { category: '식당', location: { lat, lng: 129.2 }, ...extra }), source: 'search' as const, mustVisit: null, youtube: null, hoursChecked: true });
  const skeletonOf = (d: PlanDay): TripSkeleton => ({
    days: [{ day: d.day, date: d.date, weekday: d.weekday, kind: d.kind, start: d.start, end: d.end, estimated: false, note: '', areas: d.areas, mustVisit: [], theme: '' }],
    lodging: null,
    unassigned: [],
  });

  it('출발일 아침 식당 하나가 월요일 휴무면 같은 시각에 여는 가까운 식당으로 바꾸고 영업시간 문제가 사라짐', async () => {
    const [closedOne, openOne, alsoClosed] = mergeCandidates([
      r('cl', '곱창국수 월요일 휴무', 35.8, { openingHours: every('0700', '1400', [1]) }),
      r('ok', '아침 죽집', 35.8005, { openingHours: every('0700', '1400') }),
      r('cl2', '만두집 월요일 휴무', 35.8006, { openingHours: every('0700', '1400', [1]) }),
    ]);
    const day = planDay([item(closedOne.id, closedOne.place.name, '09:00', '09:50', { place: closedOne.place, minutes: 50, hours: 'closed' })], { kind: 'half', start: '08:00', end: '10:30' });
    assert.ok(validatePlan([day], cond({})).some((i) => i.kind === 'hours'));
    const out = await checkAndFix({ c: cond({}), skeleton: skeletonOf(day), candidates: [closedOne, openOne, alsoClosed], days: [day], ai, cache: new Map(), rewrite: false });
    assert.deepEqual(out.days[0].items.map((i) => i.place.name), ['아침 죽집']);
    assert.deepEqual(out.checks.replaced, ['곱창국수 월요일 휴무 → 아침 죽집']);
    assert.ok(!out.checks.issues.some((i) => i.kind === 'hours' || i.kind === 'empty'));
  });

  it('바꿀 곳이 없으면 빈 날로 만들지 않고 그대로 두어 남은 문제로 알림', async () => {
    const [closedOne, alsoClosed] = mergeCandidates([
      r('cl', '곱창국수 월요일 휴무', 35.8, { openingHours: every('0700', '1400', [1]) }),
      r('cl2', '만두집 월요일 휴무', 35.8006, { openingHours: every('0700', '1400', [1]) }),
    ]);
    const day = planDay([item(closedOne.id, closedOne.place.name, '09:00', '09:50', { place: closedOne.place, minutes: 50, hours: 'closed' })], { kind: 'half', start: '08:00', end: '10:30' });
    const out = await checkAndFix({ c: cond({}), skeleton: skeletonOf(day), candidates: [closedOne, alsoClosed], days: [day], ai, cache: new Map(), rewrite: false });
    assert.deepEqual(out.days[0].items.map((i) => i.place.name), ['곱창국수 월요일 휴무']);
    assert.deepEqual(out.checks.replaced, []);
    assert.ok(out.checks.issues.some((i) => i.kind === 'hours'));
  });
});

describe('대화 답장의 예산 설명(budgetSummary)', () => {
  const line = (key: string, label: string, perPersonKrw: number, extra: Record<string, unknown> = {}) => ({ key, label, perPersonKrw, local: null, estimated: true, counted: true, excluded: null, note: '', ...extra });
  const base = { scope: 'all' as const, people: 3, rate: null, checkedAt: '2026-12-18', tips: [] as string[] };
  it('합계·일행 합계·예산 비교, 항목 근거, 빠진 항목, 남는 돈', () => {
    const t = budgetSummary({
      ...base,
      lines: [line('lodging', '숙소', 173330, { note: '비즈니스호텔 2박' }), line('entrance', '입장료', 0, { note: '입장료가 드는 곳 없음' }), line('flight', '항공', 0, { excluded: '항공권 있음', counted: false })] as never,
      totalKrw: 360880, limitKrw: 400000, overKrw: 0,
    });
    assert.equal(t, [
      '### 예산\n**1인 약 36만 원**, 3명이면 약 108만 원이에요. 1인 예산 약 40만 원 안이에요.',
      '| 항목 | 1인 | 어떻게 셈했나 |\n| --- | --- | --- |\n| 숙소 | 173,330원 | 비즈니스호텔 2박 |\n| 입장료 | 0원 | 입장료가 드는 곳 없음 |\n| 항공 | 빠짐 | 항공권 있음 |',
      '남는 약 39,000원은 쇼핑·기념품·간식에 쓸 수 있어요. 쇼핑 비용은 위 금액에 들어 있지 않아요.',
      '금액은 일정과 표로 잡은 추정이에요. 숙소 실제 가격을 결과의 예산 탭에 넣으면 다시 계산해요.',
    ].join('\n\n'));
  });
  it('넘으면 넘은 금액과 줄일 방법', () => {
    const t = budgetSummary({ ...base, people: 1, lines: [line('lodging', '숙소', 500000)] as never, totalKrw: 500000, limitKrw: 400000, overKrw: 100000, tips: ['숙소를 게스트하우스로 바꾸면 1인 약 8만 원 줄어요'] });
    assert.match(t, /\*\*1인 약 50만 원\*\*이에요\. 1인 예산 400,000원보다 \*\*100,000원 많아요\*\*\./);
    assert.match(t, /줄이려면\n- 숙소를 게스트하우스로/);
  });
  it('예산에 거의 꽉 차면 정확한 금액과 빠듯하다는 말', () => {
    const t = budgetSummary({ ...base, people: 1, lines: [line('flight', '항공', 698100)] as never, totalKrw: 698100, limitKrw: 700000, overKrw: 0 });
    assert.match(t, /1인 예산 700,000원에 거의 꽉 차요\(1,900원 남아요\)\./);
    assert.match(t, /예산이 빠듯해요/);
    assert.match(t, /항공 실제 가격을/);
  });
});
