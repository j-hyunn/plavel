import { NextResponse, type NextRequest } from 'next/server';
import { chatAi } from '@/lib/agent/ai';
import { readTurnRequest, runTripTurn, TurnError } from '@/lib/agent/orchestrator';
import { turnDeps } from '@/lib/agent/turn-deps';
import { eventStream, traceEvent } from '@/lib/agent/turn-stream';
import type { AgentContext } from '@/lib/agent/harness';
import { logSpent, startTurn } from '@/lib/billing/ai-log';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import { TURN_STREAM_TYPE, type ApiError, type TurnErrorCode, type TurnRequest, type TurnResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
// 한 차례에 한 단계라 대부분 짧고, 가장 긴 건 일정(후보 + AI + 경로, 90초 안이 기준)
export const maxDuration = 120;

/**
 * 에이전트 한 차례 (WBS 3.9 하네스 2/4). 화면(웹·앱)은 이 주소 하나만 부릅니다. 다음에 무엇을 할지는 서버 오케스트레이터가 코드로 정함.
 *   POST { state?, message? | answers? | continue: true | confirm: { message, scope } , lastQuestion? }
 *   → { kind, stage, state, reply, question, continue, changed, scope?, estimate?, charged, video, error? }
 * 상태(TripState)는 화면이 들고 있다가 매번 보냅니다(일정이 나온 뒤 저장은 화면이 PUT /api/trips/:id로, 5.1). continue가 true면 같은 state로 { continue: true }를 다시 보냄.
 * 일정 단계 실패는 200 + kind: failed(상태는 멈춘 단계에 남음). 조건 이해 실패·잘못된 요청만 HTTP 오류(상태 그대로).
 * 로그인한 사람만(AI 비용). 웹은 쿠키, 앱은 `Authorization: Bearer <Supabase 액세스 토큰>`.
 * `Accept: application/x-ndjson`이면 진행 상황 스트림(TurnEvent 줄들, 3.11), 아니면 JSON 하나.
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

  // 진행 상황 스트리밍(3.11): Accept에 NDJSON이 있으면 에이전트가 끝날 때마다 한 줄씩, 마지막 줄에 결과
  if (request.headers.get('accept')?.includes(TURN_STREAM_TYPE)) {
    const stream = eventStream(async (emit) => {
      const ctx = await startTurn({ ai: chatAi(), userId, tripId: ask.state.tripId, purpose: 'conditions', onTrace: (t) => { const e = traceEvent(t); if (e) emit(e); } });
      const out = await handle(ask, ctx);
      return 'response' in out ? { type: 'result', response: out.response } : { type: 'error', error: out.error, status: out.status };
    });
    return new Response(stream, { headers: { 'content-type': `${TURN_STREAM_TYPE}; charset=utf-8`, 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' } });
  }

  const ctx = await startTurn({ ai: chatAi(), userId, tripId: ask.state.tripId, purpose: 'conditions' });
  const out = await handle(ask, ctx);
  return 'response' in out ? NextResponse.json<TurnResponse>(out.response) : fail(out.error, out.status);
}

/** 차례 하나를 돌리고 기록(JSON·스트림 공통) */
async function handle(ask: ReturnType<typeof readTurnRequest>, ctx: AgentContext): Promise<{ response: TurnResponse } | { error: TurnErrorCode; status: number }> {
  try {
    const { response, failure } = await runTripTurn(ask, ctx, turnDeps);
    await logSpent(ctx, failure ? { error: failure } : undefined);
    console.info('[agent/turn]', response.stage, response.kind, response.error ?? '', ctx.steps.map((s) => `${s.step}@${s.at}`).join(' '));
    return { response };
  } catch (e) {
    if (e instanceof TurnError) {
      if (e.code === 'ai_failed') {
        console.error('[agent/turn]', e.cause);
        await logSpent(ctx, { error: e.cause });
        return { error: 'ai_failed', status: 502 };
      }
      await logSpent(ctx);
      if (e.code === 'not_found') return { error: 'bad_request', status: 404 };
      return { error: e.code, status: e.code === 'ai_not_configured' ? 503 : 400 };
    }
    console.error('[agent/turn]', e);
    await logSpent(ctx);
    return { error: 'ai_failed', status: 500 };
  }
}
