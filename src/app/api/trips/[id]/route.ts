import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import { deleteTrip, loadTrip, saveTrip } from '@/lib/trips/store';
import type { ApiError, TripDeleteResponse, TripErrorCode, TripLoadResponse, TripSaveRequest, TripSaveResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 여행 하나 저장·다시 열기 (WBS 5.1, 규칙 docs/plan.md "일정 저장과 다시 열기").
 *   GET → { title, state, chat }: 구글은 부르지 않음(구글 장소 내용은 POST /api/trips/:id/places)
 *   PUT { state, chat } → { ok, savedAt }: 일정 전 대화도(일정은 planned일 때만 덮음). 구글 장소는 ID·좌표만 남기고 저장. 지운 여행은 404
 *   DELETE → { ok }: 여행 지우기(대화·조건·일정을 지우고 목록에서 뺌, 개인정보처리방침 보유 기간)
 * 본인 여행만(남의 여행은 404). 타입은 `@/lib/types`의 TripLoadResponse·TripSaveRequest.
 */
type Params = { params: Promise<{ id: string }> };
const TRIP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 저장 요청 크기 상한(일정 15일·대화 200개를 넉넉히) */
const MAX_BODY = 1_500_000;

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

export async function GET(_request: NextRequest, { params }: Params) {
  const w = await who(params);
  if ('error' in w) return w.error;
  try {
    const trip = await loadTrip(w.userId, w.id);
    return trip ? NextResponse.json<TripLoadResponse>(trip) : fail('not_found', 404);
  } catch (e) {
    console.error('[api/trips/:id GET]', e);
    return fail('load_failed', 500);
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  const w = await who(params);
  if ('error' in w) return w.error;
  let body: { [K in keyof TripSaveRequest]?: unknown };
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return fail('bad_request', 400);
    body = JSON.parse(text);
  } catch {
    return fail('bad_request', 400);
  }
  if (!body?.state || typeof body.state !== 'object') return fail('bad_request', 400);
  try {
    const saved = await saveTrip(w.userId, w.id, body.state, body.chat);
    if (saved === false) return fail('bad_request', 400);
    return saved ? NextResponse.json<TripSaveResponse>({ ok: true, savedAt: saved.savedAt }) : fail('not_found', 404);
  } catch (e) {
    console.error('[api/trips/:id PUT]', e);
    return fail('save_failed', 500);
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const w = await who(params);
  if ('error' in w) return w.error;
  try {
    return (await deleteTrip(w.userId, w.id)) ? NextResponse.json<TripDeleteResponse>({ ok: true }) : fail('not_found', 404);
  } catch (e) {
    console.error('[api/trips/:id DELETE]', e);
    return fail('delete_failed', 500);
  }
}
