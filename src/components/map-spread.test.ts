/** 지도 핀 겹침 풀기(4.10). 실행: npm test */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mercatorPixel, spreadPins, MIN_GAP } from './map-spread';

describe('지도 핀 겹침 풀기(spreadPins)', () => {
  it('멀리 떨어진 핀은 그대로', () => {
    assert.deepEqual(spreadPins([{ x: 0, y: 0 }, { x: 100, y: 0 }]), [{ x: 0, y: 0 }, { x: 0, y: 0 }]);
  });
  it('겹친 핀은 서로 MIN_GAP 넘게 벌어지고, 떨어진 핀은 안 움직임', () => {
    const px = [{ x: 50, y: 50 }, { x: 55, y: 52 }, { x: 48, y: 60 }, { x: 300, y: 300 }];
    const d = spreadPins(px);
    const moved = px.map((p, i) => ({ x: p.x + d[i].x, y: p.y + d[i].y }));
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) assert.ok(Math.hypot(moved[i].x - moved[j].x, moved[i].y - moved[j].y) >= MIN_GAP - 1);
    assert.deepEqual(d[3], { x: 0, y: 0 });
  });
  it('메르카토르: 확대 한 단계마다 거리가 두 배', () => {
    const a = mercatorPixel(35.68, 139.76, 12), b = mercatorPixel(35.69, 139.77, 12);
    const a2 = mercatorPixel(35.68, 139.76, 13), b2 = mercatorPixel(35.69, 139.77, 13);
    assert.ok(Math.abs(Math.hypot(a2.x - b2.x, a2.y - b2.y) / Math.hypot(a.x - b.x, a.y - b.y) - 2) < 1e-6);
  });
});
