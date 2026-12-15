import { NextResponse, type NextRequest } from 'next/server';
import { chatAi } from '@/lib/agent/ai';
import { emptyConditions, type TripConditions } from '@/lib/agent/conditions';
import { AiCallError } from '@/lib/agent/llm';
import { readSkeleton, SkeletonShapeError } from '@/lib/agent/skeleton';
import { proposeSkeleton, SkeletonInputError } from '@/lib/agent/skeleton-ai';
import { logAiCalls, logAiFailure } from '@/lib/billing/ai-log';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import type { ApiError, SkeletonErrorCode, SkeletonRequest, SkeletonResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * 날짜별 지역 뼈대 (WBS 3.3). 조건이 다 모인 뒤 부릅니다. 상태(조건·뼈대)는 화면이 들고 있다가 매번 보냅니다.
 *   POST { conditions }                      → 새 뼈대
 *   POST { conditions, skeleton, message }   → 그 뼈대를 말대로 고침(날짜가 바뀌었으면 새로)
 *   → { skeleton: { days, lodging, unassigned }, reply, changed }
 * 로그인한 사람만(AI 비용). 웹은 쿠키, 앱은 `Authorization: Bearer <Supabase 액세스 토큰>`.
 * 타입은 `@/lib/types`의 SkeletonRequest·SkeletonResponse.
 */
function fail(error: SkeletonErrorCode, status: number) {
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

  let body: { [K in keyof SkeletonRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!body.conditions || typeof body.conditions !== 'object') return fail('bad_request', 400);
  const conditions = { ...emptyConditions(), ...(body.conditions as Partial<TripConditions>) } as TripConditions;
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1000) : '';
  const skeleton = message ? readSkeleton(body.skeleton) : null;

  const ai = chatAi();
  if (!ai.ready) return fail('ai_not_configured', 503);

  const purpose = skeleton ? 'skeleton_edit' : 'skeleton';
  try {
    const result = await proposeSkeleton(conditions, { ai, revise: skeleton ? { skeleton, message } : null });
    await logAiCalls({ userId, purpose, usage: [result.usage], provider: ai.provider });
    console.info('[agent/skeleton]', result.usage.model, `${result.usage.durationMs}ms`, `in ${result.usage.inputTokens} out ${result.usage.outputTokens}`);
    return NextResponse.json<SkeletonResponse>({ skeleton: result.skeleton, reply: result.reply, changed: result.changed });
  } catch (e) {
    if (e instanceof SkeletonInputError) return fail('missing_conditions', 400);
    console.error('[agent/skeleton]', e);
    if (e instanceof AiCallError || e instanceof SkeletonShapeError) await logAiFailure({ userId, purpose, provider: ai.provider, model: ai.model, error: e });
    return fail('ai_failed', e instanceof AiCallError || e instanceof SkeletonShapeError ? 502 : 500);
  }
}
