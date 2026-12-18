import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { isShareSlug } from '@/lib/trips/share';
import { sharedTripPlaces } from '@/lib/trips/store';
import type { ApiError, TripErrorCode, TripPlacesRequest, TripPlacesResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 공유받은 여행의 구글 장소 내용 받기 (WBS 5.2, 규칙 docs/plan.md "공유 링크"). 로그인 없이 열립니다.
 *   POST { ids } → { places, failed }
 * 보는 사람 화면이 페이지를 연 뒤 부릅니다(카톡 미리보기 봇은 스크립트를 돌리지 않아 구글 비용이 들지 않음).
 * 그 공유 일정에 저장된 구글 장소 ID만 받습니다. 장소 1곳에 구글 Place Details 1회(비용 줄이기 ENG-113).
 */
type Params = { params: Promise<{ slug: string }> };
const MAX_IDS = 200;

function fail(error: TripErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function POST(request: NextRequest, { params }: Params) {
  if (!isSupabaseConfigured()) return fail('not_configured', 503);
  const { slug } = await params;
  if (!isShareSlug(slug)) return fail('not_found', 404);
  let body: { [K in keyof TripPlacesRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!Array.isArray(body?.ids)) return fail('bad_request', 400);
  const ids = body.ids.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 300).slice(0, MAX_IDS);
  try {
    const out = await sharedTripPlaces(slug, ids);
    return out ? NextResponse.json<TripPlacesResponse>(out) : fail('not_found', 404);
  } catch (e) {
    console.error('[api/share/:slug/places]', e);
    return fail('load_failed', 500);
  }
}
