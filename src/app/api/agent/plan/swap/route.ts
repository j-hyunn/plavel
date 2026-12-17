import { NextResponse, type NextRequest } from 'next/server';
import { swapAgent } from '@/lib/agent/agents';
import { chatAi } from '@/lib/agent/ai';
import { emptyConditions, type TripConditions } from '@/lib/agent/conditions';
import { createAgentContext, runAgent } from '@/lib/agent/harness';
import { readPlan } from '@/lib/agent/plan';
import { SwapInputError } from '@/lib/agent/plan-swap';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import type { ApiError, SwapErrorCode, SwapRequest, SwapResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * 다른 곳으로 바꾸기 (WBS 4.8). 장소 상세에서 누르면 그 칸을 바꿀 곳을 최대 3곳 돌려줍니다.
 *   POST { conditions, plan, day, candidateId } → { options }
 * AI를 부르지 않고(기록 없음) 수정 게이지도 쓰지 않습니다(PRD). 근처 검색 1회 + 곳마다 앞뒤 이동 구간만 새로 받고,
 * 바꾼 뒤 그날 검증(validate.ts)을 통과한 곳만 돌려줍니다(plan-swap.ts). 고른 곳은 화면이 applySwap으로 일정에 넣습니다.
 * 로그인한 사람만. 타입은 `@/lib/types`의 SwapRequest·SwapResponse.
 */
function fail(error: SwapErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function POST(request: NextRequest) {
  if (isSupabaseConfigured()) {
    if (!(await getAuth()).userId) return fail('login_required', 401);
  } else if (process.env.NODE_ENV === 'production') {
    return fail('not_configured', 503);
  }

  let body: { [K in keyof SwapRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!body.conditions || typeof body.conditions !== 'object') return fail('bad_request', 400);
  const conditions = { ...emptyConditions(), ...(body.conditions as Partial<TripConditions>) } as TripConditions;
  const plan = readPlan(body.plan);
  const day = Number(body.day);
  const candidateId = typeof body.candidateId === 'string' ? body.candidateId : '';
  if (!plan || !Number.isInteger(day) || !candidateId) return fail('bad_request', 400);
  if (!conditions.destination) return fail('missing_conditions', 400);

  try {
    const r = await runAgent(swapAgent, { conditions, plan, day, candidateId }, createAgentContext({ ai: chatAi(), purpose: 'router' }));
    return NextResponse.json<SwapResponse>({ options: r.options });
  } catch (e) {
    if (e instanceof SwapInputError) return fail(e.message === 'not_found' ? 'not_found' : 'missing_conditions', e.message === 'not_found' ? 404 : 400);
    throw e;
  }
}
