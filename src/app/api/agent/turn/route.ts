import { NextResponse, type NextRequest } from 'next/server';
import { chatAi } from '@/lib/agent/ai';
import { readTurnRequest, runTripTurn, TurnError } from '@/lib/agent/orchestrator';
import { turnDeps } from '@/lib/agent/turn-deps';
import { logSpent, startTurn } from '@/lib/billing/ai-log';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import type { ApiError, TurnErrorCode, TurnRequest, TurnResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
// 한 차례에 한 단계라 대부분 짧고, 가장 긴 건 일정(후보 + AI + 경로, 90초 안이 기준)
export const maxDuration = 120;

/**
 * 에이전트 한 차례 (WBS 3.9 하네스 2/4). 화면(웹·앱)은 이 주소 하나만 부릅니다. 다음에 무엇을 할지는 서버 오케스트레이터가 코드로 정함.
 *   POST { state?, message? | answers? | continue: true | confirm: { message, scope } , lastQuestion? }
 *   → { kind, stage, state, reply, question, continue, changed, scope?, estimate?, charged, video, error? }
 * 상태(TripState)는 화면이 들고 있다가 매번 보냅니다(서버 저장은 5.x). continue가 true면 같은 state로 { continue: true }를 다시 보냄.
 * 일정 단계 실패는 200 + kind: failed(상태는 멈춘 단계에 남음). 조건 이해 실패·잘못된 요청만 HTTP 오류(상태 그대로).
 * 로그인한 사람만(AI 비용). 웹은 쿠키, 앱은 `Authorization: Bearer <Supabase 액세스 토큰>`.
 * Supabase가 없는 로컬 개발에서만 로그인 없이 됩니다. 타입은 `@/lib/types`의 TurnRequest·TurnResponse.
 */
function fail(error: TurnErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function POST(request: NextRequest) {
  let userId: string | null = null;
  if (isSupabaseConfigured()) {
    userId = (await getAuth()).userId;
    if (!userId) return fail('login_required', 401);
  } else if (process.env.NODE_ENV === 'production') {
    return fail('not_configured', 503);
  }

  let body: { [K in keyof TurnRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!body || typeof body !== 'object') return fail('bad_request', 400);
  const ask = readTurnRequest(body as Record<string, unknown>);

  const ctx = await startTurn({ ai: chatAi(), userId, tripId: ask.state.tripId, purpose: 'conditions' });
  try {
    const { response, failure } = await runTripTurn(ask, ctx, turnDeps);
    await logSpent(ctx, failure ? { error: failure } : undefined);
    console.info('[agent/turn]', response.stage, response.kind, response.error ?? '', ctx.steps.map((s) => `${s.step}@${s.at}`).join(' '));
    return NextResponse.json<TurnResponse>(response);
  } catch (e) {
    if (e instanceof TurnError) {
      if (e.code === 'ai_failed') {
        console.error('[agent/turn]', e.cause);
        await logSpent(ctx, { error: e.cause });
        return fail('ai_failed', 502);
      }
      await logSpent(ctx);
      if (e.code === 'not_found') return fail('bad_request', 404);
      return fail(e.code, e.code === 'ai_not_configured' ? 503 : 400);
    }
    console.error('[agent/turn]', e);
    await logSpent(ctx);
    return fail('ai_failed', 500);
  }
}
