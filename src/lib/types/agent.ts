/**
 * 에이전트 API 요청·응답: POST /api/agent/conditions (WBS 3.2), POST /api/agent/skeleton (WBS 3.3). 웹과 앱이 같이 씁니다.
 * 대화 상태(조건·물은 질문)는 화면이 들고 있다가 매번 보냅니다.
 */
import type { TripConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, QuestionId, TurnResult } from '@/lib/agent/questions';
import type { TripSkeleton } from '@/lib/agent/skeleton';

export type { TripConditions } from '@/lib/agent/conditions';
export type { ChipAnswers, ConversationState, Question, QuestionId } from '@/lib/agent/questions';

export type ConditionsRequest = {
  /** 지금까지 모인 조건. 첫 차례엔 비움 */
  conditions?: TripConditions | null;
  /** 이미 물은 질문(다시 묻지 않음) */
  asked?: QuestionId[];
  /** 사용자가 쓴 글. 있을 때만 AI를 부름 */
  message?: string | null;
  /** 칩 답. AI 없이 코드로 반영 */
  answers?: ChipAnswers | null;
  /** 바로 앞 질문 문장(AI가 짧은 답을 이해하도록) */
  lastQuestion?: string | null;
};

export type ConditionsResponse = TurnResult;

/** 오류 코드: login_required(401), bad_request(400), ai_not_configured·not_configured(503), ai_failed(502·500) */
export type ConditionsErrorCode = 'login_required' | 'bad_request' | 'ai_not_configured' | 'not_configured' | 'ai_failed';

// ── 날짜별 지역 뼈대 (WBS 3.3) ──────────────────────────────

export type { DayFrame, DayKind, SkeletonDay, TripSkeleton } from '@/lib/agent/skeleton';

/**
 * POST /api/agent/skeleton. 조건이 다 모인 뒤(ready) 부릅니다.
 * skeleton·message가 없으면 새로 제안, 있으면 그 뼈대를 사용자의 말대로 고칩니다(날짜가 바뀌었으면 새로 제안).
 */
export type SkeletonRequest = {
  conditions: TripConditions;
  /** 지금 화면에 보이는 뼈대(고칠 때만) */
  skeleton?: TripSkeleton | null;
  /** 고쳐 달라는 말(고칠 때만) */
  message?: string | null;
};

export type SkeletonResponse = {
  skeleton: TripSkeleton;
  /** AI 말 */
  reply: string;
  /** 고친 뒤 바뀐 날(처음 제안이면 []) */
  changed: number[];
};

/** 오류 코드: login_required(401), bad_request·missing_conditions(400), ai_not_configured·not_configured(503), ai_failed(502·500) */
export type SkeletonErrorCode = 'login_required' | 'bad_request' | 'missing_conditions' | 'ai_not_configured' | 'not_configured' | 'ai_failed';
