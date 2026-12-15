import 'server-only';
import { distanceM, estimatedTransitLeg, NoRouteError, WALK_COMPUTE_UNDER_M, walkingLeg } from './geo';
import { googleRoute } from './google';
import { kakaoTransitRoute, kakaoWalkRoute } from './kakao';
import { withTaxiFare } from './taxi';
import type { LatLng, RouteLeg } from './types';

type Point = { location: LatLng; name?: string | null };

/** 대중교통이 없을 때 도보 API를 불러 볼 최대 직선거리 */
const WALK_API_UNDER_M = 3000;
/**
 * 구글 Routes API가 대중교통 경로를 주지 않는 나라(2026-12-07 미리보기에서 확인: 도쿄 결과 없음, 오사카 도보만).
 * 이 나라는 대중교통 호출을 아예 하지 않고(요금 아낌) 추정값 + 구글 지도 링크로 대신합니다.
 */
const NO_GOOGLE_TRANSIT = new Set(['JP']);

/** 해외 대중교통을 택시·그랩으로 바꾸는 기준(2026-12-09 제현 확정, docs/test-scenarios.md "정한 것") */
export const SLOW_TRANSIT = { maxSec: 60 * 60, compareFromSec: 30 * 60, ratio: 2 } as const;

/**
 * 해외 대중교통이 너무 느리면 택시·그랩으로. 한 구간 60분 넘음, 또는 30분 이상인데 차량의 2배 이상.
 * driveSec이 없으면(차량 경로 실패) 바꾸지 않음. thrifty(예산이 빠듯한 여행)면 60분 넘을 때만.
 */
export function preferTaxi(transitSec: number, driveSec: number | null, thrifty = false): boolean {
  if (driveSec == null || driveSec <= 0) return false;
  if (transitSec > SLOW_TRANSIT.maxSec) return driveSec < transitSec;
  // 예산이 빠듯한 여행은 60분 안이면 느려도 대중교통(타이베이 혼자 60만 원 여행에 택시 57분 1,118 TWD, 3.7 검수 11번)
  if (thrifty) return false;
  return transitSec >= SLOW_TRANSIT.compareFromSec && transitSec >= SLOW_TRANSIT.ratio * driveSec;
}

/**
 * 일정 속 두 장소 사이 이동 한 구간 (WBS 2.2·2.3)
 * - 직선 1km 미만: API를 부르지 않고 걸어서 계산(source computed)
 * - 국내: 카카오 대중교통 → 없으면(3km 안) 카카오 도보 → 그래도 없으면 직선거리 추정
 * - 해외: 구글 대중교통 → 없으면 3km 안은 구글 도보, 그보다 멀면 구글 차량(택시·그랩) 경로 → 그래도 없으면 추정.
 *   대중교통이 30분 이상이면 차량 경로를 한 번 더 받아, 60분 넘거나 차량의 2배 이상이면 택시·그랩으로(preferTaxi).
 *   택시·그랩 구간엔 요금표로 추정 요금을 붙입니다(taxi.ts)
 *   일본은 구글이 대중교통을 안 주고 실제로는 전철로 다녀서, 차량 대신 대중교통 추정값 + 구글 지도 링크(3km 안은 도보)
 * - 2km 안인데 걷는 게 대중교통보다 빠르면 걷기로
 * API 오류(한도 초과 등)도 일정을 멈추지 않고 추정값으로 대신합니다(source estimate → 화면에 "추정").
 */
export async function routeBetween(
  from: Point,
  to: Point,
  opts: { domestic: boolean; departureTime?: Date; /** ISO 나라 코드(cities.ts). JP면 구글 대중교통을 건너뜀 */ country?: string; /** 예산이 빠듯한 여행(택시로 덜 바꿈) */ thrifty?: boolean },
): Promise<RouteLeg> {
  // 실제로 부른 경로 API 수(해외 구글은 1회 약 6.6원이라 수정 게이지에 셈)
  let calls = 0;
  const counted = <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => (...a: A) => {
    calls++;
    return fn(...a);
  };
  const leg = await pickRoute(from, to, opts, { google: counted(googleRoute), kakaoTransit: counted(kakaoTransitRoute), kakaoWalk: counted(kakaoWalkRoute) });
  return { ...leg, apiCalls: calls };
}

type RouteApis = { google: typeof googleRoute; kakaoTransit: typeof kakaoTransitRoute; kakaoWalk: typeof kakaoWalkRoute };

async function pickRoute(from: Point, to: Point, opts: Parameters<typeof routeBetween>[2], api: RouteApis): Promise<RouteLeg> {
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
        ? await api.kakaoTransit(from.location, to.location, names)
        : await api.google(from.location, to.location, 'transit', opts.departureTime);
      // 해외에서 대중교통으로 물었는데 3km 넘게 걷기만 나오면(밤, 노선 없는 곳) 차량으로
      if (!opts.domestic && transit.mode === 'walk' && d >= WALK_API_UNDER_M) {
        throw new NoRouteError('구글 대중교통 경로 없음(도보만)');
      }
      if (d < 2000) {
        const walk = walkingLeg(from.location, to.location, 'computed');
        if (walk.durationSec <= transit.durationSec) return walk;
      }
      if (!opts.domestic && transit.durationSec >= SLOW_TRANSIT.compareFromSec) {
        const drive = await api.google(from.location, to.location, 'drive', opts.departureTime).catch((e) => {
          if (!(e instanceof NoRouteError)) console.warn('[route] 비교용 차량 경로 실패', String(e));
          return null;
        });
        if (drive && preferTaxi(transit.durationSec, drive.durationSec, opts.thrifty)) {
          const why = `대중교통 ${Math.round(transit.durationSec / 60)}분, 차량 ${Math.round(drive.durationSec / 60)}분이라 택시·그랩으로`;
          return { ...withTaxiFare(drive, opts.country), fallbackReason: why };
        }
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
        ? await api.kakaoWalk(from.location, to.location, names)
        : await api.google(from.location, to.location, 'walk');
    } catch (e) {
      reasons.push(String(e instanceof Error ? e.message : e));
      if (!(e instanceof NoRouteError)) console.warn('[route] 도보 경로 실패, 추정값으로', String(e));
      return { ...walkingLeg(from.location, to.location, 'estimate'), fallbackReason: reasons.join(' / ') };
    }
  }
  if (!opts.domestic && !skipTransit) {
    try {
      const drive = await api.google(from.location, to.location, 'drive', opts.departureTime);
      return { ...withTaxiFare(drive, opts.country), fallbackReason: reasons.join(' / ') };
    } catch (e) {
      reasons.push(String(e instanceof Error ? e.message : e));
      if (!(e instanceof NoRouteError)) console.warn('[route] 차량 경로 실패, 추정값으로', String(e));
    }
  }
  return { ...estimatedTransitLeg(from.location, to.location), fallbackReason: reasons.join(' / ') };
}
