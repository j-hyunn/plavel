/**
 * 날짜별 지역 뼈대 규칙 테스트 (WBS 3.3). 네트워크 없이, 시나리오 11개 조건(scenarios.ts의 ideal + 칩 답)으로
 * 날마다 쓸 수 있는 시간(docs/test-scenarios.md 공통 기준 7)과 AI 답 맞추기 규칙을 확인합니다. 실제 AI 확인은 npm run check:skeleton.
 * 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TripConditions } from './conditions';
import { playScenario, SCENARIO_TODAY, SCENARIOS } from './scenarios';
import { changedDays, dayFrames, normalizeSkeleton, readSkeleton, SkeletonShapeError, type DayFrame, type SkeletonDraft } from './skeleton';

async function conditionsOf(id: string): Promise<TripConditions> {
  const s = SCENARIOS.find((x) => x.id === id)!;
  const { result } = await playScenario(s, async () => s.ideal, SCENARIO_TODAY);
  return result.state.conditions;
}

const byDay = (frames: DayFrame[], day: number) => frames.find((f) => f.day === day)!;

describe('날짜별 시간 틀(dayFrames)', () => {
  it('시나리오 11개 모두 여행 날 수만큼 나옴', async () => {
    for (const s of SCENARIOS) {
      const c = await conditionsOf(s.id);
      const frames = dayFrames(c);
      const days = (Date.parse(c.endDate!) - Date.parse(c.startDate!)) / 86_400_000 + 1;
      assert.equal(frames.length, days, s.id);
      assert.ok(frames.some((f) => f.kind === 'full' || f.kind === 'half'), `${s.id}: 일정 있는 날이 없음`);
    }
  });

  it('D1 부산: 금요일 밤 KTX 도착 → 첫날은 숙소·늦은 저녁만, 일요일 저녁 KTX 30분 전까지', async () => {
    const f = dayFrames(await conditionsOf('D1'));
    assert.equal(byDay(f, 1).kind, 'evening');
    assert.ok(byDay(f, 1).start! >= '21:40');
    assert.equal(byDay(f, 3).end, '17:30');
  });

  it('D2 제주: 국내선 도착 1시간 뒤부터, 출발 1시간 30분 전까지', async () => {
    const f = dayFrames(await conditionsOf('D2'));
    assert.equal(byDay(f, 1).start, '11:20');
    assert.equal(byDay(f, 4).end, '16:00');
    assert.equal(byDay(f, 1).estimated, false);
  });

  it('O2 오사카: 국제선 도착 1시간 30분 뒤(13:00)부터, 출발 3시간 전(17:10)까지', async () => {
    const f = dayFrames(await conditionsOf('O2'));
    assert.equal(byDay(f, 1).start, '13:00');
    assert.equal(byDay(f, 4).end, '17:10');
  });

  it('O5 파리: 18:40 도착이면 첫날은 20:10 이후 숙소·저녁만, 마지막 날 18:00까지', async () => {
    const f = dayFrames(await conditionsOf('O5'));
    assert.equal(byDay(f, 1).kind, 'evening');
    assert.equal(byDay(f, 1).start, '20:10');
    assert.equal(byDay(f, 7).end, '18:00');
    assert.equal(f.length, 7);
  });

  it('O1 도쿄: 금요일 저녁 출발 → 첫날은 저녁만', async () => {
    const f = dayFrames(await conditionsOf('O1'));
    assert.equal(byDay(f, 1).kind, 'evening');
  });

  it('O6 다낭: 밤 비행기 3박 5일 → 첫날·마지막 날은 이동만, 사이 3일에 일정', async () => {
    const f = dayFrames(await conditionsOf('O6'));
    assert.deepEqual(f.map((x) => x.kind), ['travel', 'full', 'full', 'full', 'travel']);
    assert.equal(byDay(f, 1).start, null);
  });

  it('날짜가 없으면 빈 목록', () => {
    assert.deepEqual(dayFrames({ startDate: null, endDate: null } as TripConditions), []);
  });
});

describe('AI 답 맞추기(normalizeSkeleton)', () => {
  const draft = (days: SkeletonDraft['days'], extra: Partial<SkeletonDraft> = {}): SkeletonDraft => ({
    days, lodgingArea: '미케 해변', lodgingReason: '바다와 시내 중간', reply: '묶어 봤어요.', ...extra,
  });

  it('이동일은 비우고, 꼭 갈 곳은 사용자가 말한 것만 한 번씩, 못 넣은 것은 unassigned', async () => {
    const c = await conditionsOf('O6');
    const s = normalizeSkeleton(
      draft([
        { day: 1, areas: ['인천공항'], mustVisit: ['바나힐'], theme: '출발' },
        { day: 2, areas: ['미케 해변', '한 시장'], mustVisit: ['콩 카페'], theme: '해변과 시장' },
        { day: 3, areas: ['바나힐'], mustVisit: ['바나 힐', '바나힐'], theme: '바나힐 하루' },
        { day: 4, areas: ['손짜반도'], mustVisit: [], theme: '반도 드라이브' },
        { day: 5, areas: [], mustVisit: [], theme: '' },
      ]),
      dayFrames(c),
      c,
    );
    assert.deepEqual(s.days[0].areas, []);
    assert.deepEqual(s.days[0].mustVisit, []);
    assert.deepEqual(s.days[1].mustVisit, [], '지어낸 꼭 갈 곳은 버림');
    assert.deepEqual(s.days[2].mustVisit, ['바나힐']);
    assert.deepEqual(s.unassigned, ['호이안']);
    assert.equal(s.lodging?.area, '미케 해변');
  });

  it('꼭 갈 곳을 지역 이름으로 넣었으면 그날에 붙임(오사카 교토)', async () => {
    const c = await conditionsOf('O2');
    const s = normalizeSkeleton(
      draft([
        { day: 1, areas: ['난바', '도톤보리'], mustVisit: [], theme: '' },
        { day: 2, areas: ['교토'], mustVisit: [], theme: '교토 하루' },
        { day: 3, areas: ['우메다'], mustVisit: [], theme: '' },
        { day: 4, areas: ['신세카이'], mustVisit: [], theme: '' },
      ], { lodgingArea: '우메다' }),
      dayFrames(c),
      c,
    );
    assert.deepEqual(s.days[1].mustVisit, ['교토']);
    assert.deepEqual(s.unassigned, []);
    assert.deepEqual(s.lodging, { area: '난바', booked: true, reason: '이미 잡은 숙소' }, '잡은 숙소가 AI 제안보다 우선');
  });

  it('일정 있는 날 지역이 비면 실패', async () => {
    const c = await conditionsOf('D4');
    assert.throws(
      () => normalizeSkeleton(draft([{ day: 1, areas: ['속초해수욕장'], mustVisit: [], theme: '' }]), dayFrames(c), c),
      SkeletonShapeError,
    );
  });

  it('바뀐 날 찾기, 화면이 보낸 뼈대 읽기', async () => {
    const c = await conditionsOf('D5');
    const frames = dayFrames(c);
    const a = normalizeSkeleton(draft([{ day: 1, areas: ['한옥마을'], mustVisit: [], theme: '' }, { day: 2, areas: ['객사'], mustVisit: [], theme: '' }]), frames, c);
    const b = normalizeSkeleton(draft([{ day: 1, areas: ['한옥마을'], mustVisit: [], theme: '' }, { day: 2, areas: ['덕진공원'], mustVisit: [], theme: '' }]), frames, c);
    assert.deepEqual(changedDays(a, b), [2]);
    assert.deepEqual(changedDays(null, b), []);
    assert.deepEqual(readSkeleton(JSON.parse(JSON.stringify(b))), b);
    assert.equal(readSkeleton({ days: [{ day: 1, date: 'x' }] }), null);
    assert.equal(readSkeleton('nope'), null);
  });
});
