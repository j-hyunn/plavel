/**
 * POST /api/agent/conditions 요청·응답 (WBS 3.2). 웹과 앱이 같이 씁니다.
 * 대화 상태(조건·물은 질문)는 화면이 들고 있다가 매번 보냅니다.
 */
import type { TripConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, QuestionId, TurnResult } from '@/lib/agent/questions';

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
