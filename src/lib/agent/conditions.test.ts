/**
 * 조건 이해와 칩 질문 규칙 테스트 (WBS 3.2). 네트워크 없이, AI가 첫 입력을 제대로 뽑았다고 보고(scenarios.ts의 ideal)
 * 고정 시나리오 11개에서 필요한 칩만 묻고 조건이 다 채워지는지 확인합니다. 실제 AI 확인은 npm run check:conditions.
 * 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, applyDefaults, conditionLabels, emptyConditions, mergeConditions, normalizeConditions, weekendSaturday, type TripConditions } from './conditions';
import { advance, applyChipAnswers, editQuestion, nextQuestion } from './questions';
import { EXTRACT_SCHEMA } from './extract';
import { fillNulls } from './extract-claude';
import { playScenario, SCENARIO_TODAY, SCENARIOS } from './scenarios';

const today = SCENARIO_TODAY;

describe('시나리오 11개: 필요한 칩만 묻고 조건이 채워짐', () => {
  for (const s of SCENARIOS) {
    it(`${s.id}: 질문 ${s.maxQuestions}번 안`, async () => {
      const { asked, result, unexpected } = await playScenario(s, async () => s.ideal, today);
      assert.equal(unexpected, null, `${s.id}: 필요 없는 질문 "${unexpected}" (물은 순서: ${asked.join(', ')})`);
      assert.ok(asked.length <= s.maxQuestions, `${s.id}: 질문 ${asked.length}번 (${asked.join(', ')})`);
      assert.ok(result.state.ready, `${s.id}: 조건이 다 모이지 않음`);
      const c = result.state.conditions;
      const e = s.expect;
      assert.equal(c.destination?.city, e.city);
      assert.equal(c.startDate, e.startDate);
      assert.equal(c.endDate, e.endDate);
      assert.equal(c.travelers, e.travelers);
      if (e.children) assert.deepEqual(c.children, e.children);
      if (e.budgetPerPerson !== undefined) assert.equal(c.budget?.perPerson ?? null, e.budgetPerPerson);
      if (e.budgetScope) assert.equal(c.budget?.scope, e.budgetScope);
      if (e.flight !== undefined) assert.equal(c.flight, e.flight);
      if (e.origin) assert.equal(c.origin, e.origin);
      if (e.intercityMode) assert.equal(c.intercityMode, e.intercityMode);
      if (e.localTransport) assert.equal(c.localTransport, e.localTransport);
      if (e.walking) assert.equal(c.walking, e.walking);
      if (e.lodgingBooked !== undefined) assert.equal(c.lodging?.booked, e.lodgingBooked);
      // 화면이 그릴 칸이 다 있음
      const l = conditionLabels(c, result.state.defaults);
      assert.ok(l.destination && l.dates && l.people && l.budget && l.move, `${s.id}: 요약 바 빈 칸 ${JSON.stringify(l)}`);
      assert.ok(c.walking && c.lodging && (c.interests.length || c.mustVisit.length));
    });
  }

  it('D5: 칩 대신 다른 말을 해 비어 있는 조건은 요약 바에 "기본"으로 보임', () => {
    const s = SCENARIOS.find((x) => x.id === 'D5')!;
    let c = normalizeConditions(mergeConditions(emptyConditions(), s.ideal), today);
    for (const id of ['duration', 'party', 'style'] as const) c = applyChipAnswers(c, s.answers[id]!, today);
    const result = advance(c, ['duration', 'party', 'style', 'budget', 'intercity']);
    assert.ok(result.state.ready);
    assert.ok(result.state.defaults.includes('budget'));
    assert.ok(result.state.defaults.includes('intercity'));
    assert.match(conditionLabels(result.state.conditions, result.state.defaults).budget!, /기본/);
  });
});

describe('질문 규칙', () => {
  it('질문 수와 상관없이 빠진 조건은 모두 묻는다', () => {
    const q = nextQuestion({ conditions: emptyConditions(), asked: ['party', 'style', 'budget'], defaults: [], ready: false });
    assert.equal(q?.id, 'destination');
    const c = normalizeConditions(mergeConditions(emptyConditions(), { destination: { city: '전주', country: 'KR', isDomestic: true }, startDate: '2026-12-12', nights: 1 }), today);
    const late = nextQuestion({ conditions: c, asked: ['dates', 'duration', 'party', 'style'], defaults: [], ready: false });
    assert.equal(late?.id, 'budget');
  });

  it('한 번 물은 질문은 글로 다른 말을 해도 다시 묻지 않는다', () => {
    const c = normalizeConditions(mergeConditions(emptyConditions(), { destination: { city: '부산', country: 'KR', isDomestic: true }, startDate: '2027-01-22', nights: 2 }), today);
    const first = advance(c, []);
    assert.equal(first.question?.id, 'party');
    const second = advance(c, first.state.asked);
    assert.notEqual(second.question?.id, 'party');
  });

  it('걷기 강도만 빠졌으면 따로 묻지 않는다', () => {
    const s = SCENARIOS.find((x) => x.id === 'D1')!;
    const c = normalizeConditions(mergeConditions(emptyConditions(), s.ideal), today);
    assert.equal(c.walking, null);
    assert.equal(advance(c, []).question, null);
  });

  it('항공권 "있어요"를 고르면 출발 공항은 버리고 편 시각을 묻는다', () => {
    const base = normalizeConditions(mergeConditions(emptyConditions(), { destination: { city: '도쿄', country: 'JP', isDomestic: false }, startDate: '2027-02-19', nights: 2, travelers: 2 }), today);
    const c = applyChipAnswers(base, { flight: ['have'], origin: ['인천'] }, today);
    assert.equal(c.flight, 'have');
    assert.equal(c.origin, null);
    assert.equal(advance(c, ['flight']).question?.id, 'flightTimes');
  });

  it('고속버스만 있는 도시는 이동 수단을 묻지 않고 고속버스로 채운다', () => {
    const c = normalizeConditions(
      mergeConditions(emptyConditions(), { destination: { city: '속초', country: 'KR', isDomestic: true }, startDate: '2027-02-08', nights: 1, travelers: 1, budget: { perPerson: 150_000, scope: 'all', none: false }, interests: ['바다'], lodging: { booked: false, area: '속초 해변', style: null } }),
      today,
    );
    const r = advance(c, []);
    assert.equal(r.question, null);
    assert.equal(r.state.conditions.intercityMode, 'express_bus');
  });
});

describe('요약 바에서 조건 고치기', () => {
  const tokyo = () =>
    normalizeConditions(mergeConditions(emptyConditions(), { destination: { city: '도쿄', country: 'JP', isDomestic: false }, startDate: '2027-02-19', nights: 2, travelers: 2 }), today);

  it('항목마다 맞는 칩을 다시 묻는다', () => {
    const c = tokyo();
    assert.deepEqual(editQuestion('dates', c).groups.map((g) => g.id), ['when', 'duration']);
    assert.deepEqual(editQuestion('people', c).groups.map((g) => g.id), ['partySize', 'companion']);
    assert.deepEqual(editQuestion('budget', c).groups.map((g) => g.id), ['budget']);
    assert.deepEqual(editQuestion('flight', c).groups.map((g) => g.id), ['flight', 'origin']);
    const jeonju = normalizeConditions(mergeConditions(emptyConditions(), { destination: { city: '전주', country: 'KR', isDomestic: true } }), today);
    assert.deepEqual(editQuestion('flight', jeonju).groups.map((g) => g.id), ['intercity']);
  });

  it('출발일만 바꾸면 기간은 그대로 두고 끝 날짜를 옮긴다', () => {
    const c = applyChipAnswers(tokyo(), { when: ['next'] }, today);
    assert.equal(c.nights, 2);
    assert.equal(c.endDate, addDays(c.startDate!, 2));
  });
});

describe('날짜 보정', () => {
  it('지난 날짜는 내년으로', () => {
    const c = normalizeConditions({ ...emptyConditions(), startDate: '2026-01-22', endDate: '2026-01-24' }, today);
    assert.equal(c.startDate, '2027-01-22');
    assert.equal(c.endDate, '2027-01-24');
    assert.equal(c.nights, 2);
  });
  it('해를 넘기는 여행', () => {
    const c = normalizeConditions({ ...emptyConditions(), startDate: '2026-12-30', endDate: '2026-01-02' }, today);
    assert.equal(c.endDate, '2027-01-02');
    assert.equal(c.nights, 3);
  });
  it('시작일 + 박수 → 끝 날짜, 밤 비행기 3박 5일은 박수를 그대로 둠', () => {
    assert.equal(normalizeConditions({ ...emptyConditions(), startDate: '2027-01-30', nights: 3 }, today).endDate, '2027-02-02');
    const c = normalizeConditions({ ...emptyConditions(), startDate: '2027-02-24', endDate: '2027-02-28', nights: 3 }, today);
    assert.equal(c.nights, 3);
    assert.match(conditionLabels(c).dates!, /3박 5일/);
  });
  it('이번 주말·다음 주말', () => {
    assert.equal(weekendSaturday('2026-12-09'), '2026-12-12');
    assert.equal(weekendSaturday('2026-12-12'), '2026-12-12');
    assert.equal(weekendSaturday('2026-12-13'), '2026-12-19');
    assert.equal(weekendSaturday('2026-12-09', 1), '2026-12-19');
  });
  it('잘못된 날짜·시각은 버림', () => {
    const c = normalizeConditions({ ...emptyConditions(), startDate: '내일', outbound: { date: null, departTime: '25:00', arriveTime: '9:10', from: null, to: null, timeOfDay: null } }, today);
    assert.equal(c.startDate, null);
    assert.equal(c.outbound?.departTime, null);
    assert.equal(c.outbound?.arriveTime, null);
  });
});

describe('합치기와 기본값', () => {
  it('새 말의 null은 지금 값을 지우지 않고, 목록은 더한다', () => {
    const a = mergeConditions(emptyConditions(), { travelers: 3, interests: ['맛집'] });
    const b = mergeConditions(a, { travelers: null, interests: ['카페', '맛집'] });
    assert.equal(b.travelers, 3);
    assert.deepEqual(b.interests, ['맛집', '카페']);
  });
  it('예산 "정하지 않음" 뒤에 금액을 말하면 금액으로', () => {
    const a = mergeConditions(emptyConditions(), { budget: { perPerson: null, scope: 'unknown', none: true } });
    const b = mergeConditions(a, { budget: { perPerson: 500_000, scope: 'unknown', none: false } });
    assert.deepEqual(b.budget, { perPerson: 500_000, scope: 'unknown', none: false });
  });
  it('아이·부모님 동반은 걷기 기본이 적게', () => {
    const kid = applyDefaults({ ...emptyConditions(), children: [5], travelers: 3 });
    assert.equal(kid.conditions.walking, 'low');
    const adult = applyDefaults({ ...emptyConditions(), travelers: 2 });
    assert.equal(adult.conditions.walking, 'normal');
  });
  it('가족 + 아이 나이만 말하면 어른 2명으로 본다', () => {
    const c = normalizeConditions({ ...emptyConditions(), companion: 'family', children: [7, 3] }, today);
    assert.equal(c.adults, 2);
    assert.equal(c.travelers, 4);
  });
});

describe('Claude 답 채우기', () => {
  it('Claude가 비운 칸은 null로 채워 OpenAI와 같은 모양', () => {
    const filled = fillNulls(EXTRACT_SCHEMA, { children: [], outbound: { date: '2026-12-12' } }) as Record<string, unknown>;
    assert.equal(filled.flight, null);
    assert.deepEqual(filled.outbound, { date: '2026-12-12', departTime: null, arriveTime: null, from: null, to: null, timeOfDay: null });
  });
});
