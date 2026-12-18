import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import { tripPlaces } from '@/lib/trips/store';
import type { ApiError, TripErrorCode, TripPlacesRequest, TripPlacesResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 저장한 여행의 구글 장소 내용 받기 (WBS 5.1, 규칙 docs/plan.md "일정 저장과 다시 열기").
 *   POST { ids } → { places, failed }
 * 다시 연 여행의 일정 카드를 처음 열 때(또는 수정 말을 보내기 전) 화면이 부릅니다. 장소 1곳에 구글 Place Details 1회.
 * 그 여행 일정에 저장된 구글 장소 ID만 받고, 본인 여행만(남의 여행은 404).
 */
type Params = { params: Promise<{ id: string }> };
const TRIP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 200;

function fail(error: TripErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function POST(request: NextRequest, { params }: Params) {
  if (!isSupabaseConfigured()) return fail('not_configured', 503);
  const { id } = await params;
  if (!TRIP_ID.test(id)) return fail('not_found', 404);
  const { userId } = await getAuth();
  if (!userId) return fail('login_required', 401);
  let body: { [K in keyof TripPlacesRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!Array.isArray(body?.ids)) return fail('bad_request', 400);
  const ids = body.ids.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 300).slice(0, MAX_IDS);
  try {
    const out = await tripPlaces(userId, id, ids);
    return out ? NextResponse.json<TripPlacesResponse>(out) : fail('not_found', 404);
  } catch (e) {
    console.error('[api/trips/:id/places]', e);
    return fail('load_failed', 500);
  }
}
