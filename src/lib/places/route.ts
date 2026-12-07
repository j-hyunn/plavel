import 'server-only';
import { distanceM, estimatedTransitLeg, NoRouteError, WALK_COMPUTE_UNDER_M, walkingLeg } from './geo';
import { googleRoute } from './google';
import { kakaoTransitRoute, kakaoWalkRoute } from './kakao';
import type { LatLng, RouteLeg } from './types';

type Point = { location: LatLng; name?: string | null };

/** 대중교통이 없을 때 도보 API를 불러 볼 최대 직선거리 */
const WALK_API_UNDER_M = 3000;
/**
 * 구글 Routes API가 대중교통 경로를 주지 않는 나라(2026-12-07 미리보기에서 확인: 도쿄 결과 없음, 오사카 도보만).
 * 이 나라는 대중교통 호출을 아예 하지 않고(요금 아낌) 추정값 + 구글 지도 링크로 대신합니다.
 */
const NO_GOOGLE_TRANSIT = new Set(['JP']);

/**
 * 일정 속 두 장소 사이 이동 한 구간 (WBS 2.2·2.3)
 * - 직선 1km 미만: API를 부르지 않고 걸어서 계산(source computed)
 * - 국내: 카카오 대중교통 → 없으면(3km 안) 카카오 도보 → 그래도 없으면 직선거리 추정
 * - 해외: 구글 대중교통 → 없으면 3km 안은 구글 도보, 그보다 멀면 구글 차량(택시·그랩) 경로 → 그래도 없으면 추정.
 *   일본은 구글이 대중교통을 안 주고 실제로는 전철로 다녀서, 차량 대신 대중교통 추정값 + 구글 지도 링크(3km 안은 도보)
 * - 2km 안인데 걷는 게 대중교통보다 빠르면 걷기로
 * API 오류(한도 초과 등)도 일정을 멈추지 않고 추정값으로 대신합니다(source estimate → 화면에 "추정").
 */
export async function routeBetween(
  from: Point,
  to: Point,
  opts: { domestic: boolean; departureTime?: Date; /** ISO 나라 코드(cities.ts). JP면 구글 대중교통을 건너뜀 */ country?: string },
): Promise<RouteLeg> {
  const d = distanceM(from.location, to.location);
  if (d < WALK_COMPUTE_UNDER_M) return walkingLeg(from.location, to.location, 'computed');

  const names = { from: from.name ?? undefined, to: to.name ?? undefined };
  const reasons: string[] = [];
  const skipTransit = !opts.domestic && !!opts.country && NO_GOOGLE_TRANSIT.has(opts.country);
  if (skipTransit) {
    reasons.push(`${opts.country}는 구글 대중교통 경로 없음`);
  } else {
    try {
      const transit = opts.domestic
        ? await kakaoTransitRoute(from.location, to.location, names)
        : await googleRoute(from.location, to.location, 'transit', opts.departureTime);
      // 해외에서 대중교통으로 물었는데 3km 넘게 걷기만 나오면(밤, 노선 없는 곳) 차량으로
      if (!opts.domestic && transit.mode === 'walk' && d >= WALK_API_UNDER_M) {
        throw new NoRouteError('구글 대중교통 경로 없음(도보만)');
      }
      if (d < 2000) {
        const walk = walkingLeg(from.location, to.location, 'computed');
        if (walk.durationSec <= transit.durationSec) return walk;
      }
      return transit;
    } catch (e) {
      reasons.push(String(e instanceof Error ? e.message : e));
      if (!(e instanceof NoRouteError)) console.warn('[route] 대중교통 경로 실패, 다른 방법으로', String(e));
    }
  }

  if (d < WALK_API_UNDER_M) {
    try {
      return opts.domestic
        ? await kakaoWalkRoute(from.location, to.location, names)
        : await googleRoute(from.location, to.location, 'walk');
    } catch (e) {
      reasons.push(String(e instanceof Error ? e.message : e));
      if (!(e instanceof NoRouteError)) console.warn('[route] 도보 경로 실패, 추정값으로', String(e));
      return { ...walkingLeg(from.location, to.location, 'estimate'), fallbackReason: reasons.join(' / ') };
    }
  }
  if (!opts.domestic && !skipTransit) {
    try {
      const drive = await googleRoute(from.location, to.location, 'drive', opts.departureTime);
      return { ...drive, fallbackReason: reasons.join(' / ') };
    } catch (e) {
      reasons.push(String(e instanceof Error ? e.message : e));
      if (!(e instanceof NoRouteError)) console.warn('[route] 차량 경로 실패, 추정값으로', String(e));
    }
  }
  return { ...estimatedTransitLeg(from.location, to.location), fallbackReason: reasons.join(' / ') };
}
