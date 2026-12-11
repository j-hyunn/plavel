import { NextResponse, type NextRequest } from 'next/server';
import { emptyConditions, type TripConditions } from '@/lib/agent/conditions';
import { extractConditions, ExtractError } from '@/lib/agent/extract';
import type { ChipAnswers, QuestionId } from '@/lib/agent/questions';
import { runTurn } from '@/lib/agent/turn';
import { isSupabaseConfigured, serverEnv } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import type { ApiError, ConditionsErrorCode, ConditionsRequest, ConditionsResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * 조건 대화 한 차례 (WBS 3.2). 대화 상태(조건·물은 질문)는 화면이 들고 있다가 매번 보냅니다.
 *   POST { conditions?, asked?, message?, answers?, lastQuestion? }
 *   → { state: { conditions, asked, defaults, ready }, reply, question }
 * 글(message)이 있을 때만 AI를 부르고, 칩 답(answers)은 코드로만 반영합니다.
 * 로그인한 사람만(AI 비용). 웹은 쿠키, 앱은 `Authorization: Bearer <Supabase 액세스 토큰>`.
 * Supabase가 없는 로컬 개발에서만 로그인 없이 됩니다. 타입은 `@/lib/types`의 ConditionsRequest·ConditionsResponse.
 */
function fail(error: ConditionsErrorCode, status: number) {
  return NextResponse.json<ApiError>({ error }, { status });
}

export async function POST(request: NextRequest) {
  if (isSupabaseConfigured()) {
    const { userId } = await getAuth();
    if (!userId) return fail('login_required', 401);
  } else if (process.env.NODE_ENV === 'production') {
    return fail('not_configured', 503);
  }

  let body: { [K in keyof ConditionsRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  const message = typeof body.message === 'string' ? body.message.slice(0, 1000) : null;
  const lastQuestion = typeof body.lastQuestion === 'string' ? body.lastQuestion.slice(0, 300) : null;
  const asked = Array.isArray(body.asked) ? (body.asked.filter((x) => typeof x === 'string').slice(0, 10) as QuestionId[]) : [];
  const answers = body.answers && typeof body.answers === 'object' ? (body.answers as ChipAnswers) : null;
  // 화면이 보낸 조건은 빈 조건 위에 덮어 모양을 맞춤(빠진 칸은 기본 모양으로)
  const conditions = body.conditions && typeof body.conditions === 'object' ? ({ ...emptyConditions(), ...(body.conditions as Partial<TripConditions>) } as TripConditions) : null;

  const env = serverEnv();
  if (message && !env.openaiApiKey) return fail('ai_not_configured', 503);

  try {
    const result = await runTurn({ conditions, asked, message, answers, lastQuestion }, async (args) => {
      const { patch } = await extractConditions(args, { apiKey: env.openaiApiKey, model: env.openaiChatModel });
      // 호출 기록(모델·토큰·원가)은 WBS 3.6에서 ai_calls 표에 쌓음
      return patch;
    });
    return NextResponse.json<ConditionsResponse>(result);
  } catch (e) {
    console.error('[agent/conditions]', e);
    const status = e instanceof ExtractError ? 502 : 500;
    return fail('ai_failed', status);
  }
}
