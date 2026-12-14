import { NextResponse, type NextRequest } from 'next/server';
import { planAi } from '@/lib/agent/ai';
import { emptyConditions, type TripConditions } from '@/lib/agent/conditions';
import { AiCallError } from '@/lib/agent/llm';
import { readPlan, readReviseScope } from '@/lib/agent/plan';
import { PlanInputError } from '@/lib/agent/plan-ai';
import { revisePlan } from '@/lib/agent/plan-revise';
import { userVideoCandidates, videoFailText, videoSummary } from '@/lib/agent/user-video';
import { withoutYoutubeLinks, youtubeIdsIn } from '@/lib/agent/youtube-link';
import { dayFrames, readSkeleton } from '@/lib/agent/skeleton';
import { CONFIRM_DAYS, editCostKrw, estimateEditKrw, gaugeLimit, gaugePercent, type Gauge } from '@/lib/billing/gauge';
import { logAiCalls, logAiFailure } from '@/lib/billing/ai-log';
import { chargeGauge, readGauge } from '@/lib/billing/trip-gauge';
import { isSupabaseConfigured } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import type { ApiError, PlanErrorCode, PlanReviseRequest, PlanReviseResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * 일정 부분 수정. 일정이 나온 뒤 입력창에 쓴 말로 고칠 날만 다시 짭니다(나머지 날은 그대로).
 *   POST { conditions, skeleton, plan, message, tripId, scope? } → { action, plan, skeleton, reply, changed, charged, gauge, scope?, estimate? }
 * 상태는 화면이 들고 있다가 보냅니다. 장소는 지금 일정 + 새로 확인된 후보 중에서만(지어낸 장소 0 규칙 그대로).
 * 수정 게이지(4.9, pricing.md): 실제로 바뀌었을 때만 쓴 원가(운영 단가 AI 토큰 + 해외 구글 검색·경로)만큼 줄임.
 *   질문·조건 안내·확인 요청은 줄이지 않음. 여러 날(CONFIRM_DAYS 이상)이면 먼저 confirm으로 대략 얼마나 쓸지 보여 줌.
 *   게이지가 0이어도 아직 막지 않음(결제 6.x에서 막음).
 * message에 유튜브 링크가 있으면 영상 속 장소를 찾아(user-video.ts) 고칠 날 후보 맨 앞에 넣고, 읽은 원가(Gemini·구글)도 함께 줄입니다.
 *   이번 여행지에서 하나도 못 찾으면 AI를 부르지 않고 이유만 답함(줄이지 않음).
 * 로그인한 사람만. 타입은 `@/lib/types`의 PlanReviseRequest·PlanReviseResponse.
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

  let body: { [K in keyof PlanReviseRequest]?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!body.conditions || typeof body.conditions !== 'object') return fail('bad_request', 400);
  const conditions = { ...emptyConditions(), ...(body.conditions as Partial<TripConditions>) } as TripConditions;
  const skeleton = readSkeleton(body.skeleton);
  const plan = readPlan(body.plan);
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1000) : '';
  if (!skeleton || !plan || !message) return fail('bad_request', 400);
  const frames = dayFrames(conditions);
  const sameDates = (ds: Array<{ date: string }>) => ds.length === frames.length && ds.every((d, i) => d.date === frames[i].date);
  if (!conditions.destination || !sameDates(skeleton.days) || !sameDates(plan.days)) return fail('missing_conditions', 400);
  const fixed = { ...skeleton, days: skeleton.days.map((d, i) => ({ ...d, ...frames[i] })) };

  const scope = body.scope == null ? undefined : readReviseScope(body.scope);
  if (scope === null) return fail('bad_request', 400);
  const domestic = conditions.destination.isDomestic;

  // 게이지: 본인 여행이어야 함. DB 오류면 게이지 없이 진행(수정 자체는 막지 않음)
  const tripId = typeof body.tripId === 'string' && /^[0-9a-f-]{36}$/i.test(body.tripId) ? body.tripId : null;
  let gauge: Gauge | null = null;
  if (userId && tripId) {
    try {
      gauge = await readGauge(tripId, userId);
      if (!gauge) return fail('bad_request', 404);
    } catch (e) {
      console.error('[agent/plan/revise] 게이지 읽기 실패', e);
    }
  }

  const ai = planAi();
  if (!ai.ready) return fail('ai_not_configured', 503);

  try {
    // 유튜브 링크: 영상 속 장소부터 찾음
    const videoIds = youtubeIdsIn(message);
    const video = videoIds.length ? await userVideoCandidates(videoIds, conditions, { userId, tripId }) : null;
    if (video && !video.candidates.length) {
      console.info('[agent/plan/revise] 넣은 영상에서 못 찾음', JSON.stringify({ ...videoSummary(video, null), cost: video.cost }));
      return NextResponse.json<PlanReviseResponse>({
        action: 'answer',
        plan,
        skeleton,
        reply: videoFailText(video, conditions.destination.city),
        changed: [],
        gauge,
        charged: 0,
        video: videoSummary(video, null),
      });
    }
    const said = video ? withoutYoutubeLinks(message).replace(/^\(영상\)$/, '') || '이 영상 속 장소를 일정에 넣어 줘' : message;

    const r = await revisePlan(conditions, fixed, plan, said, { ai, scope, confirmDays: CONFIRM_DAYS, video: video?.candidates });
    const base = { plan: r.plan, skeleton: r.skeleton, changed: r.changed, gauge, charged: 0, video: video ? videoSummary(video, r.action === 'edit' ? r.plan : null) : null };

    if (r.action === 'confirm' && r.scope) {
      const krw = estimateEditKrw(r.scope.days.length, domestic);
      const percent = gaugePercent(krw, gauge?.limit ?? gaugeLimit('free', domestic));
      const days = r.scope.days.map((d) => d.day).sort((a, b) => a - b);
      const reply = `${days.join('·')}일차를 다시 짜야 해요. 수정 게이지를 약 ${percent}% 써요. 진행할까요?`;
      await logAiCalls({ userId, tripId, purpose: 'edit_scope', usage: r.usage, provider: ai.provider });
      return NextResponse.json<PlanReviseResponse>({ ...base, action: 'confirm', reply, scope: r.scope, estimate: { krw, percent } });
    }

    // 실제로 바뀐 게 있을 때만 쓴 원가만큼 줄임
    let charged = 0;
    if (r.action === 'edit' && r.changed.length) {
      charged = editCostKrw({
        usage: r.usage,
        googleSearches: r.plan.stats.calls.google,
        routes: r.plan.stats.calls.routes,
        domestic,
        video: video ? { geminiInputTokens: video.cost.geminiInputTokens, geminiOutputTokens: video.cost.geminiOutputTokens, googleSearches: video.cost.googleSearches } : null,
      });
      if (gauge && userId && tripId) {
        try {
          gauge = (await chargeGauge(tripId, userId, charged)) ?? gauge;
        } catch (e) {
          console.error('[agent/plan/revise] 게이지 차감 실패', e);
        }
      }
    }
    await logAiCalls({ userId, tripId, purpose: r.action === 'edit' ? 'edit' : 'edit_scope', usage: r.usage, provider: ai.provider });
    console.info('[agent/plan/revise]', r.action, `changed ${r.changed.join(',') || '-'}`, `charged ${charged}원`, r.usage.map((u) => `${u.model} in ${u.inputTokens} out ${u.outputTokens}`).join(' / '));
    return NextResponse.json<PlanReviseResponse>({ ...base, action: r.action, reply: r.reply, gauge, charged: gauge ? charged : 0 });
  } catch (e) {
    if (e instanceof PlanInputError) return fail(e.message === 'no_candidates' ? 'no_candidates' : 'missing_conditions', e.message === 'no_candidates' ? 422 : 400);
    console.error('[agent/plan/revise]', e);
    if (e instanceof AiCallError) await logAiFailure({ userId, tripId, purpose: 'edit', provider: ai.provider, model: ai.model, error: e });
    return fail('ai_failed', e instanceof AiCallError ? 502 : 500);
  }
}
