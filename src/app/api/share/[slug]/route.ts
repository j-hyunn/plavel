import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { isShareSlug } from '@/lib/trips/share';
import { loadSharedTrip } from '@/lib/trips/store';
import type { ApiError, SharedTripResponse, TripErrorCode } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 공유받은 여행 보기 (WBS 5.2, 규칙 docs/plan.md "공유 링크"). 로그인 없이 열립니다.
 *   GET → SharedTripResponse: 일정과 목록 칸만(대화·조건 전체·취향은 없음). 구글은 부르지 않음
 * 공유를 끈 주소·지운 여행은 404. 웹은 /t/:slug 페이지가 서버에서 바로 읽고, 앱이 이 주소를 부릅니다.
 */
type Params = { params: Promise<{ slug: string }> };

function fail(error: TripErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function GET(_request: NextRequest, { params }: Params) {
  if (!isSupabaseConfigured()) return fail('not_configured', 503);
  const { slug } = await params;
  if (!isShareSlug(slug)) return fail('not_found', 404);
  try {
    const trip = await loadSharedTrip(slug);
    return trip ? NextResponse.json<SharedTripResponse>(trip) : fail('not_found', 404);
  } catch (e) {
    console.error('[api/share/:slug GET]', e);
    return fail('load_failed', 500);
  }
}
