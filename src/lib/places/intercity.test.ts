/**
 * 도시 간 KTX·고속버스 예상 요금표 규칙 테스트. 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CITIES } from './cities';
import { INTERCITY_ROUTES, intercityCities, intercityEstimate, intercityRoutes } from './intercity';

describe('도시 간 요금표', () => {
  it('값이 말이 되는 범위', () => {
    for (const r of INTERCITY_ROUTES) {
      const label = `${r.city} ${r.mode} ${r.from}`;
      assert.ok(r.fare >= 5000 && r.fare <= 80000, `${label} 요금 ${r.fare}`);
      assert.ok(r.durationMin >= 30 && r.durationMin <= 360, `${label} 시간 ${r.durationMin}`);
      assert.ok(r.dailyTrips >= 1, `${label} 편수`);
      assert.match(r.firstDeparture, /^([01]\d|2[0-4]):[0-5]\d$/);
      assert.match(r.lastDeparture, /^([01]\d|2[0-4]):[0-5]\d$/);
      if (r.fastestMin != null) assert.ok(r.fastestMin <= r.durationMin, `${label} 최단 ≤ 대표`);
      if (r.fareRange) assert.ok(r.fareRange.min <= r.fare && r.fare <= r.fareRange.max, `${label} 요금 범위`);
    }
  });

  it('같은 구간이 두 번 들어가지 않음', () => {
    const keys = INTERCITY_ROUTES.map((r) => `${r.city}|${r.mode}|${r.from}`);
    assert.equal(new Set(keys).size, keys.length);
  });

  it('국내 수집 도시(제주·서울 빼고)는 모두 표에 있음', () => {
    const have = new Set(intercityCities());
    for (const c of CITIES.filter((c) => c.isDomestic && c.city !== '제주' && c.city !== '서울')) {
      assert.ok(have.has(c.city), `${c.city} 없음`);
    }
  });

  it('서울 → 부산: KTX 먼저, 하루 편수 많은 출발역이 대표', () => {
    const legs = intercityRoutes('서울', '부산');
    assert.equal(legs[0].mode, 'ktx');
    assert.equal(legs[0].from, '서울역');
    assert.equal(legs[0].fare, 54400);
    const { ktx, bus } = intercityEstimate('서울', '부산');
    assert.equal(ktx?.to, '부산역');
    assert.equal(bus?.from, '서울고속버스터미널(경부)');
  });

  it('반대 방향은 출발·도착을 바꿔서 같은 요금', () => {
    const [go] = intercityRoutes('서울', '강릉');
    const [back] = intercityRoutes('강릉', '서울');
    assert.equal(back.reversed, true);
    assert.equal(back.from, go.to);
    assert.equal(back.to, go.from);
    assert.equal(back.fare, go.fare);
  });

  it('표 밖 구간은 빈 결과', () => {
    assert.deepEqual(intercityRoutes('부산', '여수'), []);
    assert.deepEqual(intercityRoutes('서울', '서울'), []);
    assert.deepEqual(intercityEstimate('서울', '제주'), { ktx: undefined, bus: undefined });
  });

  it('속초는 KTX 없이 고속버스만', () => {
    const { ktx, bus } = intercityEstimate('서울', '속초');
    assert.equal(ktx, undefined);
    assert.equal(bus?.fare, 24300);
  });
});
