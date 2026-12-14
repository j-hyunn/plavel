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

/**
 * 대중교통 경로를 API로 못 받을 때(일본은 구글이 대중교통을 주지 않음) 쓰는 대략값.
 * 타는 곳까지 걷기·기다리기 10분 + 직선의 1.3배를 시속 25km로(10km 넘는 몫은 60km). 화면엔 "추정" + 지도 앱 링크로 실제 경로를 보게 합니다.
 */
/** 대략값에서 시내 속도로 세는 거리(m). 넘는 몫은 전철·고속도로 속도 */
export const FAR_FROM_M = 10_000;

export function estimatedTransitLeg(from: LatLng, to: LatLng): RouteLeg {
  const d = Math.round(distanceM(from, to) * 1.3);
  // 10km까지는 시내 버스·지하철(시속 25km), 그 넘는 몫은 교외 전철·급행(시속 60km). 전엔 다 25km라 오사카 난바 → 교토가 2시간 30분으로 나옴(3.7 검수 5번)
  const t = Math.round(600 + Math.min(d, FAR_FROM_M) / (25_000 / 3600) + Math.max(0, d - FAR_FROM_M) / (60_000 / 3600));
  return {
    mode: 'transit',
    durationSec: t,
    distanceM: d,
    fare: null,
    transfers: null,
    steps: [],
    source: 'estimate',
    mapUrl: `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=transit`,
  };
}
