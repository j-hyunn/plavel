import { NextResponse, type NextRequest } from 'next/server';
import { planAi } from '@/lib/agent/ai';
import { emptyConditions, type TripConditions } from '@/lib/agent/conditions';
import { AiCallError } from '@/lib/agent/llm';
import { generatePlan, PlanInputError } from '@/lib/agent/plan-ai';
import { userVideoCandidates, videoSummary } from '@/lib/agent/user-video';
import { MAX_USER_VIDEOS } from '@/lib/agent/youtube-link';
import { dayFrames, readSkeleton } from '@/lib/agent/skeleton';
import { logAiCalls, logAiFailure } from '@/lib/billing/ai-log';
import { createTrip } from '@/lib/billing/trip-gauge';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import type { ApiError, PlanErrorCode, PlanRequest, PlanResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
// 후보 검색 + AI + 경로까지 1분 안팎이 목표(90초 넘으면 실패, test-scenarios 공통 기준 3)
export const maxDuration = 120;

/**
 * 일정 생성 (WBS 3.4). 뼈대를 받은 뒤 부릅니다. 상태(조건·뼈대)는 화면이 들고 있다가 보냅니다.
 *   POST { conditions, skeleton } → { plan: { days, lodging, missingMustVisit, stats }, reply, tripId, gauge }
 * 일정이 나오면 여행 행을 만들고 무료 수정 게이지를 채웁니다(4.9). 일정 내용은 저장하지 않음(구글 약관, 5.x).
 * videos(대화에 붙여 넣은 유튜브 영상 ID)가 있으면 영상 속 장소를 찾아 맨 앞 후보로 넣습니다(user-video.ts).
 * 장소는 카카오·구글·유튜브 DB에서 확인된 후보 중에서만 고릅니다(AI가 지어낸 번호는 버림).
 * 로그인한 사람만(AI·지도 비용). 웹은 쿠키, 앱은 `Authorization: Bearer <Supabase 액세스 토큰>`.
 * 타입은 `@/lib/types`의 PlanRequest·PlanResponse.
 */
function fail(error: PlanErrorCode, status: number) {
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

  let body: { [K in keyof PlanRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!body.conditions || typeof body.conditions !== 'object') return fail('bad_request', 400);
  const conditions = { ...emptyConditions(), ...(body.conditions as Partial<TripConditions>) } as TripConditions;
  const skeleton = readSkeleton(body.skeleton);
  if (!skeleton) return fail('bad_request', 400);
  // 날짜·시간은 화면이 보낸 값 대신 조건에서 다시 계산(뼈대 날짜가 조건과 다르면 거절)
  const frames = dayFrames(conditions);
  if (!conditions.destination || frames.length !== skeleton.days.length || frames.some((f, i) => f.date !== skeleton.days[i].date)) {
    return fail('missing_conditions', 400);
  }
  const fixed = { ...skeleton, days: skeleton.days.map((d, i) => ({ ...d, ...frames[i] })) };
  const videos = (Array.isArray(body.videos) ? body.videos : []).filter((v): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v)).slice(0, MAX_USER_VIDEOS);

  const ai = planAi();
  if (!ai.ready) return fail('ai_not_configured', 503);

  try {
    const video = videos.length ? await userVideoCandidates(videos, conditions, { userId }) : null;
    const { plan, reply, usage } = await generatePlan(conditions, fixed, { ai, extra: video?.candidates });
    console.info('[agent/plan]', usage.map((u) => `${u.model} in ${u.inputTokens} out ${u.outputTokens}`).join(' / '), JSON.stringify(plan.stats), JSON.stringify({ checks: plan.checks, budget: plan.budget && { total: plan.budget.totalKrw, over: plan.budget.overKrw } }));
    const trip = userId ? await createTrip(userId, conditions) : null;
    await logAiCalls({ userId, tripId: trip?.tripId ?? null, purpose: 'plan', usage, provider: ai.provider });
    if (video) console.info('[agent/plan] 넣은 영상', JSON.stringify({ ...videoSummary(video, plan), cost: video.cost }));
    return NextResponse.json<PlanResponse>({ plan, reply, tripId: trip?.tripId ?? null, gauge: trip?.gauge ?? null, video: video ? videoSummary(video, plan) : null });
  } catch (e) {
    if (e instanceof PlanInputError) return fail(e.message === 'no_candidates' ? 'no_candidates' : 'missing_conditions', e.message === 'no_candidates' ? 422 : 400);
    console.error('[agent/plan]', e);
    if (e instanceof AiCallError) await logAiFailure({ userId, purpose: 'plan', provider: ai.provider, model: ai.model, error: e });
    return fail('ai_failed', e instanceof AiCallError ? 502 : 500);
  }
}
