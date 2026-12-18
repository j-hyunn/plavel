import 'server-only';
import { chargeGauge, createTrip, readGauge, startTrip } from '@/lib/billing/trip-gauge';
import { areaAgent, budgetAgent, conciergeAgent, planTrip, reviseTrip, routeAgent } from './agents';
import { createAgentContext } from './harness';
import { chatAi, planAi } from './ai';
import { runAgent } from './harness';
import type { TurnDeps } from './orchestrator';
import { PlanInputError } from './plan-ai';
import { SkeletonInputError } from './skeleton-ai';
import { instantVideos } from '@/lib/collect/instant';
import { userVideoCandidates, videoFailText, videoSummary } from './user-video';

/** 오케스트레이터에 넣는 실제 에이전트·DB (테스트는 가짜를 넣음) */
export const turnDeps: TurnDeps = {
  ai: { chat: chatAi, plan: planAi },
  concierge: (input, ctx) => runAgent(conciergeAgent, input, ctx),
  route: (input, ctx) => runAgent(routeAgent, input, ctx),
  area: (input, ctx) => runAgent(areaAgent, input, ctx),
  // 예산은 AI를 안 부름(기록할 것 없음)
  rebudget: (c, plan, skeleton) => budgetAgent.run({ conditions: c, days: plan.days, lodging: skeleton?.lodging ?? plan.lodging, override: plan.budget?.override }, createAgentContext({ ai: chatAi(), purpose: 'router' })),
  plan: planTrip,
  revise: reviseTrip,
  userVideos: (ids, c, who) => userVideoCandidates(ids, c, who),
  async instant(c, who, ctx) {
    const r = await instantVideos(c, who, { remainingMs: ctx.remainingMs() });
    ctx.trace('youtube:result', { status: r.status, searches: r.searches, queued: r.queued, read: r.read, readFailed: r.readFailed, linked: r.linked, linkTried: r.linkTried, videos: r.videoIds.length });
    // 검색·읽기·연결 중 하나라도 했으면 시간을 썼으니 일정은 다음 차례에
    return { videoIds: r.videoIds, ran: r.searches > 0 || r.read + r.readFailed > 0 || r.linkTried > 0 };
  },
  videoSummary,
  videoFailText,
  startTrip,
  createTrip,
  readGauge,
  chargeGauge,
  isInputError(e) {
    if (e instanceof SkeletonInputError) return 'missing_conditions';
    if (e instanceof PlanInputError) return e.message === 'no_candidates' ? 'no_candidates' : 'missing_conditions';
    return null;
  },
};
