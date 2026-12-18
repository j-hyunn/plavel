import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import { listTrips } from '@/lib/trips/store';
import type { ApiError, TripErrorCode, TripListResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 내 여행 목록 (WBS 5.1). 일정 전 대화 중인 여행도 포함해 만든 순서 최신부터.
 *   GET → { trips }
 * 웹은 쿠키, 앱은 `Authorization: Bearer <Supabase 액세스 토큰>`. 타입은 `@/lib/types`의 TripListResponse.
 */
function fail(error: TripErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function GET() {
  if (!isSupabaseConfigured()) return fail('not_configured', 503);
  const { userId } = await getAuth();
  if (!userId) return fail('login_required', 401);
  try {
    return NextResponse.json<TripListResponse>({ trips: await listTrips(userId) });
  } catch (e) {
    console.error('[api/trips]', e);
    return fail('load_failed', 500);
  }
}
