import type { LatLng, RouteLeg } from './types';

/** 경로가 없다는 뜻(출발·도착이 같음, 근처에 길 없음 등). 오류가 아니라 다른 방법으로 넘어갈 신호 */
export class NoRouteError extends Error {}

/** 두 좌표 사이 직선거리(미터) */
export function distanceM(a: LatLng, b: LatLng) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 이 직선거리 미만이면 경로 API를 부르지 않고 도보로 계산합니다(품질 결정 2026-12-06: 1km 미만 도보 계산). */
export const WALK_COMPUTE_UNDER_M = 1000;
/** 걸음 속도(여행자 기준, 시속 4km)와 길이 직선보다 돌아가는 정도 */
const WALK_SPEED_MPS = 4000 / 3600;
const DETOUR = 1.3;

/** 직선거리로 걷는 시간·거리를 계산한 구간. source는 1km 미만이면 computed, API 실패 대신이면 estimate */
export function walkingLeg(from: LatLng, to: LatLng, source: 'computed' | 'estimate' = 'computed'): RouteLeg {
  const d = Math.round(distanceM(from, to) * DETOUR);
  const t = Math.round(d / WALK_SPEED_MPS);
  return {
    mode: 'walk',
    durationSec: t,
    distanceM: d,
    fare: null,
    transfers: 0,
    steps: [{ mode: 'walk', durationSec: t, distanceM: d }],
    source,
  };
}

/** 대중교통 경로가 없을 때 쓰는 대략값(차로 시속 30km, 직선의 1.4배). 화면엔 "추정"으로 표시 */
export function estimatedRideLeg(from: LatLng, to: LatLng): RouteLeg {
  const d = Math.round(distanceM(from, to) * 1.4);
  const t = Math.round(d / (30_000 / 3600));
  return { mode: 'drive', durationSec: t, distanceM: d, fare: null, transfers: null, steps: [], source: 'estimate' };
}
