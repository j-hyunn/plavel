import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodePolyline, thinPath } from './polyline';
import { toPlanLeg, withoutRoutePaths, type TripPlan } from '@/lib/agent/plan';

describe('지도 경로 선(4.2)', () => {
  it('구글 encoded polyline을 [lng, lat]로 풂(구글 문서 예시)', () => {
    assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ]);
  });
  it('깨진 글자는 그때까지 읽은 점만', () => {
    assert.deepEqual(decodePolyline('_p~iF~ps|U_ulL'), [[-120.2, 38.5]]);
  });
  it('점이 많으면 처음·끝을 남기고 솎음', () => {
    const pts = Array.from({ length: 1000 }, (_, i) => [127 + i / 1e4, 37 + i / 1e4] as [number, number]);
    const t = thinPath(pts, 150);
    assert.equal(t.length, 150);
    assert.deepEqual(t[0], [127, 37]);
    assert.deepEqual(t.at(-1), [127.0999, 37.0999]);
  });
  it('toPlanLeg: 경로 API 선만 담고 계산·추정 구간은 null', () => {
    const base = { mode: 'walk' as const, durationSec: 600, distanceM: 800, steps: [] };
    assert.deepEqual(toPlanLeg({ ...base, source: 'kakao', path: [[127.1, 37.3], [127.2, 37.4]] }).path, [[127.1, 37.3], [127.2, 37.4]]);
    assert.equal(toPlanLeg({ ...base, source: 'google', encodedPolyline: '_p~iF~ps|U_ulLnnqC' }).path?.length, 2);
    assert.equal(toPlanLeg({ ...base, source: 'computed', path: [[127.1, 37.3], [127.2, 37.4]] }).path, null);
    assert.equal(toPlanLeg({ ...base, source: 'estimate' }).path, null);
  });
  it('withoutRoutePaths: 저장 전 경로 선을 뺌', () => {
    const leg = toPlanLeg({ mode: 'walk', durationSec: 600, distanceM: 800, steps: [], source: 'kakao', path: [[127.1, 37.3], [127.2, 37.4]] });
    const plan = { days: [{ items: [{ legToNext: leg }, { legToNext: null }] }] } as unknown as TripPlan;
    const out = withoutRoutePaths(plan);
    assert.equal(out.days[0].items[0].legToNext?.path, null);
    assert.ok(plan.days[0].items[0].legToNext?.path, '원본은 그대로');
  });
});
