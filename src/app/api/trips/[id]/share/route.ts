import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { requestOrigin } from '@/lib/request-origin';
import { getAuth } from '@/lib/supabase/server';
import { shareTrip, unshareTrip } from '@/lib/trips/store';
import { shareUrl } from '@/lib/trips/share';
import type { ApiError, TripErrorCode, TripShareResponse, TripUnshareResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 공유 링크 켜기·끄기 (WBS 5.2, 규칙 docs/plan.md "공유 링크").
 *   POST → { url, slug }: 공유 켜기. 이미 켜져 있으면 같은 주소. 일정이 있는 여행만
 *   DELETE → { ok }: 공유 끄기. 그 주소는 더는 열리지 않음(다시 켜면 새 주소)
 * 본인 여행만(남의 여행·지운 여행은 404).
 */
type Params = { params: Promise<{ id: string }> };
const TRIP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(error: TripErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

async function who(params: Params['params']) {
  if (!isSupabaseConfigured()) return { error: fail('not_configured', 503) } as const;
  const { id } = await params;
  if (!TRIP_ID.test(id)) return { error: fail('not_found', 404) } as const;
  const { userId } = await getAuth();
  if (!userId) return { error: fail('login_required', 401) } as const;
  return { id, userId } as const;
}

export async function POST(_request: NextRequest, { params }: Params) {
  const w = await who(params);
  if ('error' in w) return w.error;
  try {
    const slug = await shareTrip(w.userId, w.id);
    if (!slug) return fail('not_found', 404);
    return NextResponse.json<TripShareResponse>({ url: shareUrl(await requestOrigin(), slug), slug });
  } catch (e) {
    console.error('[api/trips/:id/share POST]', e);
    return fail('share_failed', 500);
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const w = await who(params);
  if ('error' in w) return w.error;
  try {
    return (await unshareTrip(w.userId, w.id)) ? NextResponse.json<TripUnshareResponse>({ ok: true }) : fail('not_found', 404);
  } catch (e) {
    console.error('[api/trips/:id/share DELETE]', e);
    return fail('share_failed', 500);
  }
}
