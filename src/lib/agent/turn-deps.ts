import 'server-only';
import { chargeGauge, createTrip, readGauge } from '@/lib/billing/trip-gauge';
import { areaAgent, conciergeAgent, planTrip, reviseTrip } from './agents';
import { chatAi, planAi } from './ai';
import { runAgent } from './harness';
import type { TurnDeps } from './orchestrator';
import { PlanInputError } from './plan-ai';
import { SkeletonInputError } from './skeleton-ai';
import { userVideoCandidates, videoFailText, videoSummary } from './user-video';

/** 오케스트레이터에 넣는 실제 에이전트·DB (테스트는 가짜를 넣음) */
export const turnDeps: TurnDeps = {
  ai: { chat: chatAi, plan: planAi },
  concierge: (input, ctx) => runAgent(conciergeAgent, input, ctx),
  area: (input, ctx) => runAgent(areaAgent, input, ctx),
  plan: planTrip,
  revise: reviseTrip,
  userVideos: (ids, c, who) => userVideoCandidates(ids, c, who),
  videoSummary,
  videoFailText,
  createTrip,
  readGauge,
  chargeGauge,
  isInputError(e) {
    if (e instanceof SkeletonInputError) return 'missing_conditions';
    if (e instanceof PlanInputError) return e.message === 'no_candidates' ? 'no_candidates' : 'missing_conditions';
    return null;
  },
};
