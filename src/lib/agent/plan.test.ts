/**
 * 일정 생성 규칙 테스트 (WBS 3.4). 네트워크 없이 후보 합치기, AI 답 맞추기(지어낸 번호 버리기), 시간표를 확인합니다.
 * 실제 AI·지도 확인은 npm run check:plan.
 * 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Place, RouteLeg } from '@/lib/places/types';
import { buildPlanPrompt, candidateLine, departureAt, nearAnchor, withoutAirportInside } from './plan-ai';
import { emptyConditions } from './conditions';
import { withoutYoutubeLinks, youtubeIdsIn } from './youtube-link';
import { chainKey, legKey, legLabel, mergeCandidates, oneBranchPerChain, normalizePlan, composePlanReply, readPlan, readReviseScope, videoNotes, schedulePlanDay, toPlanLeg, type PlanCandidate, type PlanDraft, type RawCandidate } from './plan';
import type { SkeletonDay, TripSkeleton } from './skeleton';

const place = (id: string, name: string, lat: number, lng: number, extra: Partial<Place> = {}): Place => ({
  provider: 'kakao',
  providerPlaceId: id,
  name,
  category: '식당',
  location: { lat, lng },
  isDomestic: true,
  ...extra,
});

const raw = (p: Place, extra: Partial<RawCandidate> = {}): RawCandidate => ({ place: p, source: 'search', mustVisit: null, youtube: null, hoursChecked: false, ...extra });

const day = (n: number, extra: Partial<SkeletonDay> = {}): SkeletonDay => ({
  day: n,
  date: `2027-01-2${n}`,
  weekday: '금',
  kind: 'full',
  start: '09:00',
  end: '21:00',
  estimated: false,
  note: '',
  areas: ['해운대'],
  mustVisit: [],
  theme: '',
  ...extra,
});

const skeleton = (days: SkeletonDay[]): TripSkeleton => ({ days, lodging: null, unassigned: [] });

describe('후보 합치기(mergeCandidates)', () => {
  it('같은 곳(같은 ID 또는 200m 안 같은 이름)은 하나로, 유튜브 정보는 살림', () => {
    const yt = { mentions: 4, videoId: 'abc', timestampSeconds: 30, note: null };
    const out = mergeCandidates([
      raw(place('1', '해운대암소갈비집', 35.16, 129.16)),
      raw(place('1', '해운대암소갈비집', 35.16, 129.16), { source: 'youtube', youtube: yt }),
      raw(place('g9', '해운대 암소갈비집', 35.1601, 129.1601, { provider: 'google' })),
      raw(place('2', '다른집', 35.17, 129.17)),
    ]);
    assert.equal(out.length, 2);
    assert.equal(out[0].youtube?.mentions, 4);
    assert.equal(out[0].source, 'youtube');
    assert.deepEqual(out.map((c) => c.id), ['p1', 'p2']);
  });

  it('숙소·교통은 빼고(꼭 갈 곳이면 남김), 꼭 갈 곳 → 유튜브(많이 나온 순) → 검색 순으로 번호', () => {
    const out = mergeCandidates([
      raw(place('s', '검색집', 35.1, 129.1)),
      raw(place('h', '호텔', 35.2, 129.2, { category: '숙소' })),
      raw(place('t', '부산역', 35.3, 129.3, { category: '교통' })),
      raw(place('y1', '영상1', 35.4, 129.4), { youtube: { mentions: 1, videoId: 'a', timestampSeconds: null, note: null } }),
      raw(place('y5', '영상5', 35.5, 129.5), { youtube: { mentions: 5, videoId: 'b', timestampSeconds: null, note: null } }),
      raw(place('m', '감천문화마을', 35.6, 129.6, { category: '관광지' }), { mustVisit: '감천문화마을' }),
    ]);
    assert.deepEqual(out.map((c) => c.place.name), ['감천문화마을', '영상5', '영상1', '검색집']);
  });

  it('큰 장소 안의 부속 장소("불국사 다보탑")는 큰 장소 하나로, 멀거나 이름만 비슷하면 그대로', () => {
    const out = mergeCandidates([
      raw(place('1', '불국사', 35.79, 129.332, { category: '관광지' })),
      raw(place('2', '불국사 다보탑', 35.7898, 129.3321, { category: '관광지' })),
      raw(place('3', '불국사 백운교', 35.7896, 129.3319, { category: '관광지' })),
      raw(place('4', '불국사역', 35.776, 129.304, { category: '관광지' })),
      raw(place('5', '불국사 맛집', 35.9, 129.5)),
    ]);
    assert.deepEqual(out.map((c) => c.place.name).sort(), ['불국사', '불국사 맛집', '불국사역']);
  });

  it('지역 중심 2.5km 안이면 그 지역 이름을 붙임', () => {
    const out = mergeCandidates([raw(place('1', 'a', 35.1587, 129.1604)), raw(place('2', 'b', 35.0, 129.0))], [{ area: '해운대', center: { lat: 35.1587, lng: 129.1604 } }]);
    assert.equal(out[0].area, '해운대');
    assert.equal(out[1].area, null);
  });
});

describe('AI 답 맞추기(normalizePlan)', () => {
  const cands: PlanCandidate[] = mergeCandidates([
    raw(place('1', '국밥집', 35.16, 129.16)),
    raw(place('2', '카페', 35.161, 129.161, { category: '카페' })),
    raw(place('3', '해변', 35.162, 129.162, { category: '관광지' })),
    raw(place('4', '감천문화마을', 35.09, 129.01, { category: '관광지' }), { mustVisit: '감천문화마을' }),
  ]);
  const id = (name: string) => cands.find((c) => c.place.name === name)!.id;

  it('후보 목록에 없는 번호(지어낸 장소)는 버리고, 일정엔 후보만 남음', () => {
    const draft: PlanDraft = {
      days: [{ day: 1, items: [{ id: id('국밥집'), start: '12:00', minutes: 60, why: '' }, { id: 'p999', start: '14:00', minutes: 60, why: '' }, { id: '해운대 횟집', start: '18:00', minutes: 60, why: '' }] }],
      reply: '',
    };
    const n = normalizePlan(draft, skeleton([day(1)]), cands, { mustVisit: [] });
    assert.equal(n.droppedUnknown, 2);
    assert.deepEqual(n.days[0].items.map((i) => i.candidate.place.name), ['국밥집']);
    for (const d of n.days) for (const i of d.items) assert.ok(cands.includes(i.candidate));
  });

  it('장소 설명(does·why·tip)과 하루 설명(point)을 다듬어 남기고, 빈 팁은 뺌', () => {
    const draft: PlanDraft = {
      days: [{
        day: 1,
        point: '  해운대 쪽만 돌아요. ',
        items: [
          { id: id('국밥집'), start: '12:00', minutes: 60, does: ' 돼지국밥을 먹어요 ', why: '유튜버 4명이 간 곳이라 점심으로', tip: '점심엔 20분쯤 기다려요' },
          { id: id('카페'), start: '14:00', minutes: 40, does: '', why: '바다가 보이는 카페', tip: '' },
        ],
      }],
      reply: '',
    };
    const n = normalizePlan(draft, skeleton([day(1)]), cands, { mustVisit: [] });
    assert.equal(n.days[0].frame.point, '해운대 쪽만 돌아요.');
    const [a, b] = n.days[0].items;
    assert.equal(a.does, '돼지국밥을 먹어요');
    assert.equal(a.tip, '점심엔 20분쯤 기다려요');
    assert.equal('does' in b, false);
    assert.equal('tip' in b, false);
  });

  it('놀이공원·테마파크는 AI가 짧게 넣어도 최소 머무는 시간까지 늘림', () => {
    const park = mergeCandidates([raw(place('mz', '메이즈랜드', 33.49, 126.81, { categoryDetail: '여행 > 관광,명소 > 테마파크' }))]);
    const n = normalizePlan({ days: [{ day: 1, items: [{ id: park[0].id, start: '17:00', minutes: 50, why: '' }] }], reply: '' }, skeleton([day(1)]), park, { mustVisit: [] });
    assert.equal(n.days[0].items[0].minutes, 120);
  });

  it('같은 곳을 두 번 넣으면 뒤엣것을 버리고, 이동만 하는 날은 비움', () => {
    const draft: PlanDraft = {
      days: [
        { day: 1, items: [{ id: id('카페'), start: '10:00', minutes: 40, why: '' }] },
        { day: 2, items: [{ id: id('카페'), start: '10:00', minutes: 40, why: '' }, { id: id('해변'), start: '11:00', minutes: 60, why: '' }] },
        { day: 3, items: [{ id: id('국밥집'), start: '10:00', minutes: 40, why: '' }] },
      ],
      reply: '',
    };
    const n = normalizePlan(draft, skeleton([day(1), day(2), day(3, { kind: 'travel', start: null, end: null })]), cands, { mustVisit: [] });
    assert.equal(n.droppedDuplicate, 1);
    assert.deepEqual(n.days[1].items.map((i) => i.candidate.place.name), ['해변']);
    assert.equal(n.days[2].items.length, 0);
  });

  it('머무는 시간은 20~240분, 시각이 이상하면 앞 장소 뒤로, 시간순 정렬', () => {
    const draft: PlanDraft = {
      days: [{ day: 1, items: [{ id: id('해변'), start: '15:00', minutes: 999, why: '' }, { id: id('국밥집'), start: '25:99', minutes: 5, why: '' }] }],
      reply: '',
    };
    const n = normalizePlan(draft, skeleton([day(1)]), cands, { mustVisit: [] });
    const [a, b] = n.days[0].items;
    assert.equal(a.candidate.place.name, '해변');
    assert.equal(a.minutes, 240);
    assert.equal(b.start, 15 * 60 + 240);
    assert.equal(b.minutes, 20);
  });

  it('AI가 빠뜨린 꼭 갈 곳은 뼈대가 정한 날 끝에 붙이고, 후보가 없으면 missing, 지역 이름이면 들어간 것으로 봄', () => {
    const sk = skeleton([day(1), day(2, { mustVisit: ['감천문화마을'], areas: ['남포동', '교토'] })]);
    const n = normalizePlan({ days: [{ day: 2, items: [{ id: id('국밥집'), start: '12:00', minutes: 60, why: '' }] }], reply: '' }, sk, cands, {
      mustVisit: ['감천문화마을', '교토', '없는곳'],
    });
    assert.deepEqual(n.days[1].items.map((i) => i.candidate.place.name), ['국밥집', '감천문화마을']);
    assert.equal(n.days[1].items[1].start, 13 * 60);
    assert.deepEqual(n.missingMustVisit, ['없는곳']);
  });

  it('답 모양이 깨져도 멈추지 않음', () => {
    const n = normalizePlan({ days: null, reply: 1 } as unknown as PlanDraft, skeleton([day(1)]), cands, { mustVisit: [] });
    assert.equal(n.days[0].items.length, 0);
  });
});

describe('시간표(schedulePlanDay)', () => {
  const cands = mergeCandidates([
    raw(place('a', 'A', 35.16, 129.16)),
    raw(place('b', 'B', 35.2, 129.2)),
    raw(place('c', 'C', 35.21, 129.21)),
  ]);
  const [A, B, C] = cands;
  const leg = (min: number): RouteLeg => ({ mode: 'transit', durationSec: min * 60, distanceM: 5000, steps: [{ mode: 'subway', line: '2호선', durationSec: min * 60, distanceM: 5000 }], source: 'kakao' });

  it('앞 장소가 끝나고 이동한 뒤로 미루고, 구간을 붙임', () => {
    const legs = new Map([[legKey(A, B), leg(30)]]);
    const s = schedulePlanDay({ start: '09:00', end: '21:00' }, [{ candidate: A, start: 600, minutes: 60, why: '' }, { candidate: B, start: 650, minutes: 60, why: '' }], legs, { byCar: false });
    assert.equal(s.items[1].start, 690); // 11:00 끝 + 30분 이동 = 11:30
    assert.equal(s.items[0].legToNext?.durationSec, 1800);
    assert.equal(s.items[1].legToNext, null);
  });

  it('끝 시각을 넘으면 줄이거나 빼고, 빠진 자리는 대략값으로 이음', () => {
    const legs = new Map([[legKey(A, B), leg(30)]]);
    const s = schedulePlanDay(
      { start: '09:00', end: '12:00' },
      [{ candidate: A, start: 540, minutes: 150, why: '' }, { candidate: B, start: 700, minutes: 60, why: '' }, { candidate: C, start: 710, minutes: 60, why: '' }],
      legs,
      { byCar: false },
    );
    assert.equal(s.dropped, 2);
    assert.deepEqual(s.items.map((i) => i.candidate.place.name), ['A']);
  });

  it('꼭 갈 곳은 시간이 넘어도 남김', () => {
    const must = { ...C, mustVisit: '꼭' };
    const s = schedulePlanDay({ start: '09:00', end: '10:00' }, [{ candidate: A, start: 540, minutes: 60, why: '' }, { candidate: must, start: 600, minutes: 60, why: '' }], new Map(), { byCar: true });
    assert.equal(s.items.length, 2);
    assert.equal(s.items[0].legToNext?.source, 'estimate');
  });
});

describe('화면 글자', () => {
  it('카카오 노선은 첫 노선만, "일반" 꼬리표는 뗌. 추정이면 "약"', () => {
    const l = toPlanLeg({ mode: 'transit', durationSec: 1200, distanceM: 4000, steps: [{ mode: 'walk', durationSec: 60, distanceM: 50 }, { mode: 'bus', line: '급행 1003, 일반 307', durationSec: 900, distanceM: 3900 }, { mode: 'subway', line: '일반 2호선', durationSec: 300, distanceM: 1000 }], source: 'kakao' });
    assert.equal(legLabel(l), '급행 1003 → 2호선 · 20분');
    const car = toPlanLeg({ mode: 'drive', durationSec: 600, distanceM: 5000, steps: [{ mode: 'car', line: '택시', durationSec: 600, distanceM: 5000 }], source: 'google' }, '렌터카');
    assert.equal(legLabel(car), '렌터카 · 10분');
    assert.equal(legLabel({ ...car, source: 'estimate', mode: 'walk' }), '도보 약 10분');
  });
});

describe('구글 대중교통 출발 시각(departureAt)', () => {
  const now = new Date('2026-12-11T00:00:00Z');
  it('현지 시각을 UTC로 바꿈(도쿄 +9, 파리 겨울 +1)', () => {
    assert.equal(departureAt('2027-01-05', '10:00', 'Asia/Tokyo', now).toISOString(), '2027-01-05T01:00:00.000Z');
    assert.equal(departureAt('2027-01-05', '10:00', 'Europe/Paris', now).toISOString(), '2027-01-05T09:00:00.000Z');
  });
  it('90일보다 멀면 같은 요일·시각의 가까운 미래로 당김', () => {
    const d = departureAt('2027-06-01', '10:00', 'Asia/Tokyo', now);
    assert.ok(d.getTime() > now.getTime() && d.getTime() <= now.getTime() + 8 * 86_400_000);
    assert.equal(d.getUTCDay(), new Date('2027-06-01T01:00:00Z').getUTCDay());
    assert.equal(d.getUTCHours(), 1);
  });
});

describe('영업시간 원문(hoursText)', () => {
  it('구글은 그날 요일 줄, TourAPI는 이어서 자름, 없으면 null', async () => {
    const { hoursText } = await import('./plan');
    const google = { periods: [], source: 'google' as const, text: ['월요일: 오전 9:00~오후 6:00', '화요일: 휴무일', '수요일: 오전 9:00~오후 6:00', '목요일: 오전 9:00~오후 6:00', '금요일: 오전 11:00~오후 9:00', '토요일: 휴무일', '일요일: 휴무일'] };
    assert.equal(hoursText(google, 5), '금요일 11:00–21:00');
    assert.equal(hoursText({ periods: [], source: 'google' as const, text: ['일요일: 오전 12:00~오후 12:30'] }, 0), '일요일 00:00–12:30');
    const tour = { periods: [], source: 'tour_api' as const, text: ['하절기 10:00~18:00\n동절기 10:00~17:00', '쉬는 날: 1월 1일'] };
    assert.equal(hoursText(tour, 1), '하절기 10:00–18:00 동절기 10:00–17:00 · 쉬는 날: 1월 1일');
    assert.equal(hoursText(tour, 1, 10), '하절기 10:00…');
    assert.equal(hoursText({ periods: [], source: 'tour_api' }), null);
    assert.equal(hoursText(null), null);
  });
});

describe('부분 수정 도우미', () => {
  const item = (id: string, name: string, start: string, extra: Record<string, unknown> = {}) => ({
    candidateId: id, place: place(id, name, 35.1, 129.1), start, end: start, minutes: 60, why: '', youtube: null, mustVisit: null, hours: 'unknown' as const, hoursChecked: false, legToNext: null, ...extra,
  });
  const pday = (n: number, items: ReturnType<typeof item>[], extra: Record<string, unknown> = {}) => ({ ...day(n), items, ...extra });
  const basePlan = async () => {
    const { mergeRevisedDays } = await import('./plan');
    return { mergeRevisedDays, plan: { days: [pday(1, [item('a', 'A', '10:00')]), pday(2, [item('b', 'B', '10:00')])], lodging: null, missingMustVisit: [], stats: {} as never } };
  };

  it('틀(날짜·인원·숙소·현지 이동)이 바뀌면 처음부터, 관심사·꼭 갈 곳·메모·예산만 바뀌면 부분 수정', async () => {
    const { needsFullReplan } = await import('./plan');
    const { emptyConditions } = await import('./conditions');
    const a = { ...emptyConditions(), startDate: '2027-01-22', endDate: '2027-01-24', travelers: 3 };
    assert.equal(needsFullReplan(a, { ...a, interests: ['맛집'], mustVisit: ['광안리'], notes: ['낮잠'], budget: { perPerson: 1, scope: 'all', none: false } }), false);
    assert.equal(needsFullReplan(a, { ...a, endDate: '2027-01-25' }), true);
    assert.equal(needsFullReplan(a, { ...a, travelers: 4 }), true);
    assert.equal(needsFullReplan(a, { ...a, localTransport: 'rental_car' }), true);
  });

  it('고친 날만 바꿔 끼우고, 바뀐 날을 찾고, 꼭 갈 곳 누락을 다시 셈', async () => {
    const { mergeRevisedDays, plan } = await basePlan();
    const { changedPlanDays } = await import('./plan');
    const revised = pday(2, [item('c', 'C', '11:00', { mustVisit: '광안리' })]);
    // 해운대는 그날 지역이라 들어간 것으로 봄, 없는곳은 누락
    const next = mergeRevisedDays(plan as never, [revised as never], ['광안리', '해운대', '없는곳']);
    assert.equal(next.days[0], plan.days[0]);
    assert.equal(next.days[1].items[0].place.name, 'C');
    assert.deepEqual(next.missingMustVisit, ['없는곳']);
    assert.deepEqual(changedPlanDays(plan as never, next), [2]);
  });

  it('수정 결과 문장: 검증이 뺀 곳을 밝히고, 바뀐 날이 없으면 답(answer)으로', async () => {
    const { revisionOutcome } = await import('./plan');
    const d = (...names: string[]) => ({ items: names.map((n) => ({ place: place(n, n, 35.1, 129.1) })) });
    // O3: 아메리칸 빌리지 저녁을 넣었다고 답했지만 검증이 다시 짜며 빠지고 결과가 원래와 같음
    const none = revisionOutcome({ aiReply: '셋째 날 저녁을 수나가와로 바꿨어요.', draft: [d('수족관', '수나가와')], result: [d('수족관', '이자카야')], changed: [] });
    assert.equal(none.action, 'answer');
    assert.match(none.reply, /^수나가와는 .*넣지 못했어요/);
    assert.doesNotMatch(none.reply, /바꿨어요/);
    // 일부만 빠짐: AI 답 뒤에 뺀 곳을 붙임(받침 있으면 "은")
    const part = revisionOutcome({ aiReply: '저녁을 바꿨어요.', draft: [d('수족관', '맘스치킨점')], result: [d('수족관', '다리')], changed: [3] });
    assert.equal(part.action, 'edit');
    assert.equal(part.reply, '저녁을 바꿨어요. 다만 맘스치킨점은 이동 시간이나 영업시간 기준에 맞지 않아 뺐어요.');
    // D1: 이미 맞아서 그대로 둠 → 답으로, AI 설명 유지
    const same = revisionOutcome({ aiReply: '이미 광안리 횟집이라 그대로 두었어요.', draft: [d('횟집')], result: [d('횟집')], changed: [] });
    assert.deepEqual(same, { action: 'answer', reply: '이미 광안리 횟집이라 그대로 두었어요.' });
    // 다 들어감: AI 답 그대로
    assert.deepEqual(revisionOutcome({ aiReply: '바꿨어요.', draft: [d('A')], result: [d('A')], changed: [2] }), { action: 'edit', reply: '바꿨어요.' });
  });

  it('화면이 보낸 일정은 ID·좌표·시각이 있는 장소만 남김', async () => {
    const { readPlan } = await import('./plan');
    const bad = { ...item('', '가짜', '10:00') };
    const noTime = { ...item('x', 'X', '25:00') };
    const r = readPlan({ days: [pday(1, [item('a', 'A', '10:00'), bad, noTime] as never)], lodging: null, missingMustVisit: [] });
    assert.deepEqual(r?.days[0].items.map((i) => i.place.name), ['A']);
    assert.equal(readPlan({ days: [] }), null);
    assert.equal(readPlan('x'), null);
  });

  it('화면이 보낸 일정의 예산은 남기고, 넣은 실제 가격은 걸러서 이어 감(4.4)', async () => {
    const { readPlan } = await import('./plan');
    const days = [pday(1, [item('a', 'A', '10:00')])];
    const budget = { lines: [], totalKrw: 1000, override: { lodging: 300_000, food: 5, flight: -1 } };
    assert.deepEqual(readPlan({ days, budget })?.budget?.override, { lodging: 300_000 });
    assert.equal(readPlan({ days, budget: { ...budget, override: { food: 1 } } })?.budget?.override, undefined);
    assert.equal(readPlan({ days, budget: { totalKrw: 'x' } })?.budget, null);
  });
});

it('readReviseScope: 확인받은 범위를 다듬어 읽고, 모양이 틀리면 null', () => {
  const s = readReviseScope({ days: [{ day: 2, areas: [' 해운대 ', '', 3, 'a', 'b', 'c'], theme: '바다' }, { day: 'x' }], searches: ['횟집', '카페', '빵집'] });
  assert.deepEqual(s, { days: [{ day: 2, areas: ['해운대', 'a', 'b'], theme: '바다' }], searches: ['횟집', '카페'] });
  assert.equal(readReviseScope({ days: [] }), null);
  assert.equal(readReviseScope('x'), null);
});

it('youtubeIdsIn: watch·youtu.be·shorts 링크에서 ID를 순서대로, 중복 없이 최대 2개', () => {
  const t = '이거 반영해줘 https://www.youtube.com/watch?v=abcDEF12345&t=30s 그리고 youtu.be/abcDEF12345 또 https://youtube.com/shorts/ZZZzzz_-999 m.youtube.com/watch?feature=share&v=QQQqqq11111';
  assert.deepEqual(youtubeIdsIn(t), ['abcDEF12345', 'ZZZzzz_-999']);
  assert.deepEqual(youtubeIdsIn('부산 2박 3일'), []);
  assert.equal(withoutYoutubeLinks('이 영상 https://youtu.be/abcDEF12345 넣어줘'), '이 영상 (영상) 넣어줘');
});

it('mergeCandidates: 넣은 영상 장소는 꼭 갈 곳 다음, 다른 유튜브 장소보다 앞', () => {
  const at = (lat: number) => ({ lat, lng: 127 });
  const mk = (name: string, lat: number, yt: { mentions: number; userVideo?: boolean } | null): RawCandidate => ({
    place: { provider: 'kakao', providerPlaceId: name, name, category: '식당', location: at(lat) } as Place,
    source: yt ? 'youtube' : 'search',
    mustVisit: null,
    youtube: yt ? { mentions: yt.mentions, videoId: 'v', timestampSeconds: null, note: null, userVideo: yt.userVideo } : null,
    hoursChecked: false,
  });
  const out = mergeCandidates([mk('검색', 35.0, null), mk('유명', 35.1, { mentions: 5 }), mk('넣은', 35.2, { mentions: 1, userVideo: true })]);
  assert.deepEqual(out.map((c) => c.place.name), ['넣은', '유명', '검색']);
  // 같은 곳이 공용 유튜브 후보로도 있으면 넣은 영상 표시가 남음
  const both = mergeCandidates([mk('유명', 35.1, { mentions: 5 }), { ...mk('유명2', 35.1, { mentions: 1, userVideo: true }), place: mk('유명', 35.1, null).place }]);
  assert.equal(both.length, 1);
  assert.equal(both[0].youtube?.userVideo, true);
  assert.equal(both[0].youtube?.mentions, 5);
});

describe('공항·역 쪽 후보를 프롬프트에(3.7 검수 5번)', () => {
  const cands = mergeCandidates([
    raw(place('a', '코우리 대교', 26.70, 128.02, { category: '관광지' })),
    raw(place('b', '세나가지마', 26.18, 127.64, { category: '관광지' })),
    raw(place('c', '아메리칸 빌리지', 26.32, 127.76, { category: '쇼핑' })),
  ]);
  const naha = { kind: 'depart' as const, name: '나하 공항', location: { lat: 26.2, lng: 127.65 } };

  it('공항 안(300m) 가게는 후보에서 뺌(꼭 갈 곳 제외), 역은 그대로', () => {
    const inAirport = mergeCandidates([
      raw(place('x', '엔제리너스 제주국제공항점', 26.2001, 127.6501, { category: '카페' })),
      raw(place('y', '공항 전망대', 26.2002, 127.6502, { category: '관광지' }), { mustVisit: '공항 전망대' }),
      raw(place('z', '세나가지마', 26.18, 127.64, { category: '관광지' })),
    ]);
    const a = { arrive: { ...naha, kind: 'arrive' as const }, depart: naha, lodging: null };
    assert.deepEqual(withoutAirportInside(inAirport, a, 'airport').map((x) => x.place.name), ['공항 전망대', '세나가지마']);
    assert.equal(withoutAirportInside(inAirport, a, 'station').length, 3);
  });

  it('가까운 순으로 번호와 거리', () => {
    const line = nearAnchor(naha, cands);
    assert.match(line, /^p2 \d\.\dkm, p3 \d+km, p1 \d+km$/);
  });

  it('마지막 날 뼈대 줄에 "끝: 나하 공항으로"와 가까운 후보, 규칙에 공항 쪽으로', () => {
    const c = { ...emptyConditions(), destination: { city: '오키나와', country: 'JP', isDomestic: false }, startDate: '2027-01-21', endDate: '2027-01-22', nights: 1 };
    const { system, user } = buildPlanPrompt(c, skeleton([day(1), day(2)]), cands, undefined, { arrive: { ...naha, kind: 'arrive' }, depart: naha, lodging: null });
    assert.match(user, /2일차.*끝: 나하 공항으로\(가까운 후보 p2/);
    assert.match(user, /1일차.*시작: 나하 공항\(가까운 후보 p2/);
    assert.match(system, /공항·역 반대쪽 먼 곳을 넣지 마/);
  });
});

describe('같은 체인은 한 지점만(3.7 검수 6번)', () => {
  it('체인 이름', () => {
    assert.equal(chainKey('규카츠 모토무라 난바 미도스지점'), '규카츠 모토무라');
    assert.equal(chainKey('규카츠 모토무라 루쿠아점'), '규카츠 모토무라');
    assert.equal(chainKey('딘타이펑 신셩점'), '딘타이펑');
    assert.equal(chainKey('一蘭 道頓堀店'), '一蘭');
    assert.equal(chainKey('규카츠 교토가츠규 우메다점'), '규카츠 교토가츠규');
    assert.equal(chainKey('성산일출봉'), null);
    assert.equal(chainKey('Le Petit Marché'), null);
  });
  it('먼저 나온 지점만 남기고, 꼭 갈 곳 지점이 있으면 그것만', () => {
    const list = mergeCandidates([
      raw(place('a', '규카츠 모토무라 난바점', 34.66, 135.50)),
      raw(place('b', '규카츠 모토무라 루쿠아점', 34.70, 135.49)),
      raw(place('c', '규카츠 모토무라 교토 포르타점', 34.98, 135.75), { mustVisit: '모토무라 교토' }),
      raw(place('d', '규카츠 교토가츠규 우메다점', 34.70, 135.50)),
    ]);
    assert.deepEqual(oneBranchPerChain(list).map((x) => x.place.providerPlaceId).sort(), ['c', 'd']);
  });
});

describe('장소가 나온 영상 목록', () => {
  it('출처 영상을 맨 앞에, 같은 영상은 한 번, 최대 5개', async () => {
    const { mergeVideos } = await import('./plan');
    const v = (id: string, t: number | null = null) => ({ videoId: id, timestampSeconds: t });
    const a = { mentions: 3, videoId: 'A', timestampSeconds: 10, note: null, videos: [v('A', 10), v('B'), v('C', 30)] };
    const b = { mentions: 4, videoId: 'C', timestampSeconds: 30, note: null, videos: [v('C', 30), v('D'), v('E'), v('F')] };
    assert.deepEqual(mergeVideos(a, b).map((x) => x.videoId), ['A', 'B', 'C', 'D', 'E']);
  });
});

describe('영상 메모 고르기(videoNotes)', () => {
  it('한국어·긴 메모를 먼저 최대 2개, 다른 메모에 들어 있는 짧은 메모와 영어 팁은 뺌', () => {
    const r = videoNotes(['딸기 모찌 맛집', 'Famous mochi shop.', '딸기모찌', '쑥 아이스크림도 먹음'], ['Cash only', '줄이 길어 먼저 대기줄 확인']);
    assert.deepEqual(r.notes, ['쑥 아이스크림도 먹음', '딸기 모찌 맛집']);
    assert.equal(r.note, '쑥 아이스크림도 먹음');
    assert.equal(r.tip, '줄이 길어 먼저 대기줄 확인');
  });

  it('메모가 없으면 빈 목록', () => {
    assert.deepEqual(videoNotes([], []), { note: null, notes: [], tip: null });
  });

  it('후보 줄에 메모·팁이 들어감', () => {
    const [c] = mergeCandidates([raw(place('9', '삼대옥', 35.1, 129.0), { source: 'youtube', youtube: { mentions: 4, videoId: 'v', timestampSeconds: null, ...videoNotes(['딸기 모찌 맛집'], ['대기줄 확인']) } })]);
    const line = candidateLine(c);
    assert.match(line, /영상 4개 \| 메모: 딸기 모찌 맛집 \| 팁: 대기줄 확인/);
  });

  it('같은 장소 후보를 합치면 두 쪽 메모를 모음', () => {
    const p = place('9', '삼대옥', 35.1, 129.0);
    const [c] = mergeCandidates([
      raw(p, { source: 'youtube', youtube: { mentions: 3, videoId: 'a', timestampSeconds: null, ...videoNotes(['딸기 모찌 맛집']) } }),
      raw(p, { source: 'youtube', youtube: { mentions: 1, videoId: 'b', timestampSeconds: null, userVideo: true, ...videoNotes(['쑥 아이스크림을 먹음'], ['오전에 가면 덜 붐빔']) } }),
    ]);
    assert.deepEqual(c.youtube?.notes, ['쑥 아이스크림을 먹음', '딸기 모찌 맛집']);
    assert.equal(c.youtube?.tip, '오전에 가면 덜 붐빔');
  });
});

describe('저장된 일정 읽기(readPlan)의 설명 칸', () => {
  it('does·tip·point가 있으면 남기고, 없는 예전 일정도 읽힘', () => {
    const item = (extra: Record<string, unknown>) => ({
      candidateId: 'p1', place: place('1', '국밥집', 35.16, 129.16), start: '12:00', end: '13:00', minutes: 60, why: '이유', youtube: null, mustVisit: null, hours: 'open', hoursChecked: true, legToNext: null, ...extra,
    });
    const plan = readPlan({ days: [{ ...day(1), date: '2027-01-21', point: '해운대만 돌아요.', items: [item({ does: '국밥을 먹어요', tip: '줄 있음' }), item({ candidateId: 'p2', place: place('2', '카페', 35.161, 129.161) })] }] });
    assert.ok(plan);
    assert.equal(plan.days[0].point, '해운대만 돌아요.');
    assert.equal(plan.days[0].items[0].does, '국밥을 먹어요');
    assert.equal(plan.days[0].items[0].tip, '줄 있음');
    assert.equal(plan.days[0].items[1].does, undefined);
  });
});

describe('새 일정 답장(composePlanReply)', () => {
  const item = (candidateId: string, name: string) => ({ candidateId, place: place(candidateId, name, 35, 129) });
  const days = [
    { day: 1, date: '2027-02-19', weekday: '금', kind: 'evening' as const, areas: ['시부야'], theme: '', point: '공항에서 와서 시부야만 가볍게 돌아요.', items: [item('p1', '시부야 스카이')] },
    { day: 2, date: '2027-02-20', weekday: '토', kind: 'full' as const, areas: ['아사쿠사', '긴자'], theme: '', point: '아침엔 아사쿠사, 오후엔 긴자예요.', items: [item('p2', '센소지')] },
    { day: 3, date: '2027-02-21', weekday: '일', kind: 'travel' as const, areas: [], theme: '', point: '', items: [] },
  ];
  it('요약 → 이렇게 짠 이유 → 날마다 → 꼭 챙길 곳(최종 일정에 있는 곳만)', () => {
    const r = composePlanReply({
      summary: '신주쿠를 거점으로 동서로 나눠 돌아요.',
      reasons: ['- 야경이 관심사라 전망대를 저녁에 넣었어요', '', 3],
      highlights: [{ id: 'p1', why: '해 질 녘 야경' }, { id: 'p9', why: '검수가 뺀 곳' }, { id: 'p1', why: '중복' }, { id: 'p2', why: '' }],
    }, days);
    assert.equal(r, [
      '신주쿠를 거점으로 동서로 나눠 돌아요.',
      '### 이렇게 짠 이유\n- 야경이 관심사라 전망대를 저녁에 넣었어요',
      '### 여행 구성\n| 날짜 | 지역 | 이날의 핵심 |\n| --- | --- | --- |\n| **1일차** 2/19(금) | 시부야 | 공항에서 와서 시부야만 가볍게 돌아요. |\n| **2일차** 2/20(토) | 아사쿠사·긴자 | 아침엔 아사쿠사, 오후엔 긴자예요. |\n| **3일차** 2/21(일) | - | 이동하는 날이에요 |',
      '### 이번 여행에서 꼭 챙길 곳\n- **시부야 스카이** — 해 질 녘 야경\n- **센소지**',
    ].join('\n\n'));
  });
  it('재료가 없으면 요약만', () => {
    assert.equal(composePlanReply({ summary: '짰어요.' }, days.map((d) => ({ ...d, point: undefined }))), '짰어요.');
  });
});
