import { NextResponse, type NextRequest } from 'next/server';
import { budgetAgent } from '@/lib/agent/agents';
import { readBudgetOverride } from '@/lib/agent/budget';
import { emptyConditions, type TripConditions } from '@/lib/agent/conditions';
import { readPlan } from '@/lib/agent/plan';
import { createAgentContext } from '@/lib/agent/harness';
import { chatAi } from '@/lib/agent/ai';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import type { ApiError, BudgetErrorCode, BudgetRequest, BudgetResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 예산 탭 실제 가격 (WBS 4.4). 예약 사이트에서 본 항공·숙소·KTX 가격을 넣으면 예산을 다시 셉니다.
 *   POST { conditions, plan, override } → { budget }
 * override는 일행 전체 금액(원)이고 1인 금액은 인원수로 나눕니다. 보낸 일정의 장소·이동으로 나머지 항목을 다시 추정하고,
 * 환율은 서버가 읽습니다(budget.ts·budgetRates). AI를 부르지 않아 기록·게이지가 없습니다.
 * 로그인한 사람만(다른 에이전트 API와 같게). 타입은 `@/lib/types`의 BudgetRequest·BudgetResponse.
 */
function fail(error: BudgetErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function POST(request: NextRequest) {
  if (isSupabaseConfigured()) {
    if (!(await getAuth()).userId) return fail('login_required', 401);
  } else if (process.env.NODE_ENV === 'production') {
    return fail('not_configured', 503);
  }

  let body: { [K in keyof BudgetRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!body.conditions || typeof body.conditions !== 'object') return fail('bad_request', 400);
  const conditions = { ...emptyConditions(), ...(body.conditions as Partial<TripConditions>) } as TripConditions;
  const plan = readPlan(body.plan);
  if (!plan) return fail('bad_request', 400);
  if (!conditions.destination) return fail('missing_conditions', 400);

  const budget = await budgetAgent.run(
    { conditions, days: plan.days, lodging: plan.lodging, override: readBudgetOverride(body.override) },
    createAgentContext({ ai: chatAi(), purpose: 'router' }),
  );
  return NextResponse.json<BudgetResponse>({ budget });
}
