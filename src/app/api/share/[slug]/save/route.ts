import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import { isShareSlug } from '@/lib/trips/share';
import { saveSharedTrip } from '@/lib/trips/store';
import type { ApiError, SharedTripSaveResponse, TripErrorCode } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 공유받은 일정을 내 여행에 담기 (WBS 5.3, 규칙 docs/plan.md "내 여행에 담기"). 로그인 필요.
 *   POST → { tripId, copied }: 담은 여행은 /plan?trip=<tripId>. 본인 여행이거나 이미 담았으면 그 여행(copied: false)
 * 웹은 쿠키, 앱은 `Authorization: Bearer <Supabase 액세스 토큰>`. 공유를 끈 주소·지운 여행은 404.
 */
type Params = { params: Promise<{ slug: string }> };

function fail(error: TripErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function POST(_request: NextRequest, { params }: Params) {
  if (!isSupabaseConfigured()) return fail('not_configured', 503);
  const { slug } = await params;
  if (!isShareSlug(slug)) return fail('not_found', 404);
  const { userId } = await getAuth();
  if (!userId) return fail('login_required', 401);
  try {
    const out = await saveSharedTrip(userId, slug);
    return out ? NextResponse.json<SharedTripSaveResponse>(out) : fail('not_found', 404);
  } catch (e) {
    console.error('[api/share/:slug/save]', e);
    return fail('save_failed', 500);
  }
}
