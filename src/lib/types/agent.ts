/**
 * 에이전트 API 요청·응답: POST /api/agent/conditions (WBS 3.2), POST /api/agent/skeleton (WBS 3.3), POST /api/agent/plan (WBS 3.4). 웹과 앱이 같이 씁니다.
 * 대화 상태(조건·물은 질문)는 화면이 들고 있다가 매번 보냅니다.
 */
import type { TripConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, QuestionId, TurnResult } from '@/lib/agent/questions';
import type { TripSkeleton } from '@/lib/agent/skeleton';
import type { ReviseScope, TripPlan } from '@/lib/agent/plan';
import type { Gauge } from '@/lib/billing/gauge';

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

// ── 일정 생성 (WBS 3.4) ──────────────────────────────────────

export type { CandidateYoutube, HoursCheck, PlanDay, PlanItem, PlanLeg, PlanStats, ReviseScope, TripPlan } from '@/lib/agent/plan';
export type { Gauge } from '@/lib/billing/gauge';

/**
 * POST /api/agent/plan. 뼈대(3.3)를 받은 뒤 부릅니다. 장소는 카카오·구글·유튜브 DB에서 확인된 곳만 들어갑니다.
 */
export type PlanRequest = {
  conditions: TripConditions;
  /** /api/agent/skeleton이 돌려준 뼈대 그대로 */
  skeleton: TripSkeleton;
  /** 일정 전에 대화에 붙여 넣은 유튜브 영상 ID(`youtubeIdsIn`, 최대 2개). 영상 속 장소를 먼저 넣음 */
  videos?: string[];
};

/** 사용자가 넣은 유튜브 영상을 읽은 결과 */
export type VideoSummary = {
  videoIds: string[];
  /** 영상에서 뽑은 장소 수 */
  extracted: number;
  /** 그중 이번 여행지의 실제 장소로 찾은 수 */
  matched: number;
  /** 그중 일정에 들어간 수 */
  used: number;
  /** 영상이 다른 도시를 다루는 것 같으면 그 도시 */
  otherCity: string | null;
  /** 읽지 못함: no_key(키 없음) · unreadable(비공개·없는 영상 등) · busy(잠시 뒤 다시) */
  error: 'no_key' | 'unreadable' | 'busy' | null;
};

export type PlanResponse = {
  plan: TripPlan;
  /** AI 말(일정의 큰 흐름) */
  reply: string;
  /** 만들어진 여행 ID. 수정할 때 같이 보냄. DB가 없거나 실패하면 null(그땐 게이지 없이 동작) */
  tripId: string | null;
  /** 수정 게이지(원). 화면엔 비율로만 보여 줌. tripId가 없으면 null */
  gauge: Gauge | null;
  /** videos를 보냈을 때 영상 읽은 결과 */
  video: VideoSummary | null;
};

/**
 * 오류 코드: login_required(401), bad_request·missing_conditions(400),
 * no_candidates(422: 그 도시에서 확인된 장소를 하나도 못 찾음), ai_not_configured·not_configured(503), ai_failed(502·500)
 */
export type PlanErrorCode = 'login_required' | 'bad_request' | 'missing_conditions' | 'no_candidates' | 'ai_not_configured' | 'not_configured' | 'ai_failed';

/**
 * POST /api/agent/plan/revise. 일정이 나온 뒤 입력창에 쓴 말로 일정 일부만 고칩니다(나머지 날은 그대로).
 * 날짜·인원처럼 시간 틀이 바뀌는 조건 변경은 여기 말고 처음부터 다시 짭니다(`needsFullReplan`).
 * message에 유튜브 링크가 있으면 서버가 영상을 읽어 그 속 장소를 고칠 날에 넣습니다(읽기 원가도 게이지에서 줄어듦).
 */
export type PlanReviseRequest = {
  conditions: TripConditions;
  skeleton: TripSkeleton;
  plan: TripPlan;
  message: string;
  /** /api/agent/plan이 돌려준 여행 ID(게이지 차감 대상) */
  tripId?: string | null;
  /** 여러 날 수정을 사용자가 확인했을 때, confirm 응답의 scope를 그대로 */
  scope?: ReviseScope;
};

export type PlanReviseResponse = {
  /**
   * edit: 고침 · answer: 질문에 답만 · conditions: 조건 요약 바로 바꿔 달라고 안내
   * confirm: 여러 날을 한 번에 고치는 요청이라 아직 안 고침. estimate를 보여 주고, 확인하면 scope를 붙여 다시 보냄
   */
  action: 'edit' | 'answer' | 'conditions' | 'confirm';
  plan: TripPlan;
  skeleton: TripSkeleton;
  reply: string;
  /** 바뀐 날 */
  changed: number[];
  /** confirm일 때 확인받을 범위 */
  scope?: ReviseScope;
  /** confirm일 때 대략 쓸 게이지(원·%) */
  estimate?: { krw: number; percent: number };
  /** 이번에 줄어든 게이지(원). 바뀐 게 없거나 게이지가 없으면 0 */
  charged: number;
  /** 줄인 뒤의 게이지. tripId가 없으면 null */
  gauge: Gauge | null;
  /** message에 유튜브 링크가 있었을 때 영상 읽은 결과 */
  video: VideoSummary | null;
};
