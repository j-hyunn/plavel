/**
 * 에이전트 API 요청·응답: POST /api/agent/turn (WBS 3.9, 화면은 이것만 부름), POST /api/agent/conditions (WBS 3.2), POST /api/agent/skeleton (WBS 3.3), POST /api/agent/plan (WBS 3.4), POST /api/agent/budget (WBS 4.4). 웹과 앱이 같이 씁니다.
 * 대화 상태(조건·물은 질문)는 화면이 들고 있다가 매번 보냅니다.
 */
import type { BudgetOverride, TripBudget } from '@/lib/agent/budget';
import type { TripConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, ConversationState, Question, QuestionId, TurnResult } from '@/lib/agent/questions';
import type { TripSkeleton } from '@/lib/agent/skeleton';
import type { ReviseScope, TripPlan } from '@/lib/agent/plan';
import type { Gauge } from '@/lib/billing/gauge';
import type { SwapOption } from '@/lib/agent/swap';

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

// ── 예산 탭 실제 가격 (WBS 4.4) ──────────────────────────────

export type { BudgetKey, BudgetLine, BudgetOverride, TripBudget } from '@/lib/agent/budget';

/**
 * POST /api/agent/budget. 예산 탭에서 항공·숙소·KTX 같은 항목에 실제 가격을 넣으면 예산을 다시 셉니다(AI 없음, 게이지 안 씀).
 * override는 지금까지 넣은 값 전부(일행 전체 금액, 원). 항목을 빼면 다시 추정값으로 돌아갑니다.
 * 응답의 budget을 일정(plan.budget)에 넣어 두면 이후 일정 수정·예산 변경에도 넣은 값이 이어집니다.
 */
export type BudgetRequest = {
  conditions: TripConditions;
  plan: TripPlan;
  override: BudgetOverride;
};

export type BudgetResponse = { budget: TripBudget | null };

/** 오류 코드: login_required(401), bad_request·missing_conditions(400), not_configured(503) */
export type BudgetErrorCode = 'login_required' | 'bad_request' | 'missing_conditions' | 'not_configured';

// ── 예약 탭 (WBS 4.5) ────────────────────────────────────

/** 일정의 plan.booking. 서버가 조건·숙소 지역으로 만든 예약 사이트 검색 링크(결정 12: 대행·제휴 없이 링크만) */
export type { BookingItem, BookingKind, BookingSite, TripBooking } from '@/lib/booking/links';

// ── 다른 곳으로 바꾸기 (WBS 4.8) ──────────────────────────────

export type { SwapOption } from '@/lib/agent/swap';

/**
 * POST /api/agent/plan/swap. 장소 상세의 "다른 곳으로 바꾸기". 그 칸 근처의 같은 종류(식당·카페·관광지) 중
 * 실제 이동 구간으로 그날 시간표를 다시 맞춰 검증을 통과한 곳을 최대 3곳 돌려줍니다. AI를 부르지 않고 수정 게이지도 쓰지 않습니다.
 * 고른 곳은 화면이 applySwap(`@/lib/agent/swap`)으로 일정에 넣습니다(다시 부르지 않음).
 */
export type SwapRequest = {
  conditions: TripConditions;
  plan: TripPlan;
  /** 바꿀 칸이 있는 날 */
  day: number;
  /** 바꿀 칸(PlanItem.candidateId) */
  candidateId: string;
};

/** options가 비면 근처에 바꿀 만한 곳이 없음(또는 꼭 갈 곳이라 바꾸지 않음) */
export type SwapResponse = { options: SwapOption[] };

/** 오류 코드: login_required(401), bad_request·missing_conditions(400), not_found(404: 일정에 없는 칸), not_configured(503) */
export type SwapErrorCode = 'login_required' | 'bad_request' | 'missing_conditions' | 'not_found' | 'not_configured';

// ── 에이전트 한 차례 (WBS 3.9, 하네스 2/4) ──────────────────────

/**
 * 여행 하나의 대화 상태. 화면이 들고 있다가 매번 보내고, 서버가 새 상태를 돌려줍니다(일정이 나온 뒤엔 PUT /api/trips/:id로 저장, 5.1).
 * 날짜·시간은 서버가 조건에서 다시 계산하므로 화면이 바꿔 보내도 쓰지 않습니다.
 *  - collecting: 조건을 모으는 중(칩 질문)
 *  - planning: 조건이 다 모여 일정을 짜는 중. continue로 다음 단계(지역 뼈대 → 일정)를 부름. 실패해도 여기에 멈춰 있고 다시 continue하면 멈춘 단계부터
 *  - planned: 일정이 나옴. 이후 말은 고칠 날만 다시 짬(날짜·인원 등 틀이 바뀌면 planning으로)
 */
export type TripPhase = 'collecting' | 'planning' | 'planned';

export type TripState = ConversationState & {
  phase: TripPhase;
  /** 날짜별 지역 뼈대(planning 중 첫 단계가 끝나면, 또는 일정과 함께) */
  skeleton: TripSkeleton | null;
  /** 지금 보이는 일정. 다시 짜는 중(planning)에도 앞 일정을 그대로 둠 */
  plan: TripPlan | null;
  /** 일정이 나올 때 만든 여행 ID(수정 게이지 대상) */
  tripId: string | null;
  /** 수정 게이지(원, 화면엔 %만). 서버가 DB 값으로 다시 읽음 */
  gauge: Gauge | null;
  /** 일정 전에 대화에 붙여 넣은 유튜브 영상 ID(일정 짤 때 영상 속 장소를 먼저 넣음) */
  videos: string[];
  /**
   * 즉석 유튜브 검색(4.6c) 결과: 그 여행지(city)에서 읽어 둔 영상 ID. 일정 차례에 실제 장소와 맞춰 후보에 넣음.
   * 비었거나 여행지가 바뀌면 일정 전에 youtube 단계를 한 번 돎(수집 도시면 바로 건너뜀)
   */
  instant: { city: string; videoIds: string[] } | null;
};


/**
 * POST /api/agent/turn. 말·칩 답·이어서·확인 중 하나를 보냅니다. 다음에 무엇을 할지는 서버가 정합니다.
 * 응답의 continue가 true면 화면은 같은 state로 { continue: true }를 다시 보냅니다(일정이 나올 때까지).
 */
export type TurnRequest = {
  /** 지금 상태. 첫 차례엔 비움 */
  state?: TripState | null;
  /** 사용자가 쓴 글(유튜브 링크 포함 가능) */
  message?: string | null;
  /** 칩 답. AI 없이 코드로 반영 */
  answers?: ChipAnswers | null;
  /** 바로 앞 질문 문장(AI가 짧은 답을 이해하도록) */
  lastQuestion?: string | null;
  /** planning 중 다음 단계 진행. 실패 뒤 "다시 짜기"도 이것 */
  continue?: boolean;
  /** 여러 날 수정 확인 카드에서 "진행": confirm 응답의 scope와 그때의 말 */
  confirm?: { message: string; scope: ReviseScope } | null;
};

/**
 * 이번 차례에 일어난 일
 *  - question: 빠진 조건을 칩으로 물음 · reply: 답만(바뀐 것 없음)
 *  - progress: 단계 하나가 끝나고 이어서 부를 것(continue: true)
 *  - plan: 새 일정 · edit: 고친 일정(changed) · confirm: 여러 날 수정 전 확인(scope·estimate)
 *  - failed: 일정 단계가 실패(error). 상태는 멈춘 단계에 남아 continue로 이어 감
 */
export type TurnKind = 'question' | 'reply' | 'progress' | 'plan' | 'edit' | 'confirm' | 'failed';
/** 이번 차례에 돈 단계(화면 진행 표시용) */
export type TurnStage = 'conditions' | 'skeleton' | 'youtube' | 'plan' | 'revise';

export type TurnResponse = {
  kind: TurnKind;
  stage: TurnStage;
  state: TripState;
  reply: string;
  /** kind가 question일 때 칩 질문 */
  question: Question | null;
  /** true면 같은 state로 { continue: true }를 다시 보냄 */
  continue: boolean;
  /** 고친 날(edit) */
  changed: number[];
  /** confirm일 때 확인받을 범위와 대략 쓸 게이지 */
  scope?: ReviseScope;
  estimate?: { krw: number; percent: number };
  /** 이번에 줄어든 게이지(원) */
  charged: number;
  /** 영상을 읽었으면 그 결과 */
  video: VideoSummary | null;
  /** failed일 때 이유: missing_conditions · no_candidates · ai_not_configured · ai_failed */
  error?: PlanErrorCode;
};

/**
 * 진행 상황 스트리밍(3.11). 요청에 `Accept: application/x-ndjson`을 붙이면 응답이 한 줄에 이벤트 하나(JSON)인 스트림으로 옵니다.
 * 붙이지 않으면 예전처럼 TurnResponse JSON 하나(스트림을 못 읽는 곳용). 웹·앱 공통 형식.
 *  - step: 에이전트 하나가 시작·끝·실패함(at은 차례 시작부터 ms)
 *  - ping: 10초마다. 이것도 안 오면 연결이 끊긴 것으로 봄
 *  - result: 마지막 줄. JSON 응답과 같은 TurnResponse
 *  - error: 마지막 줄. JSON 응답이면 HTTP 오류였을 것(status는 그 코드)
 * result·error 없이 스트림이 끝나면 연결이 끊긴 것입니다(상태는 보낸 그대로라 다시 보내면 이어 감).
 */
export type TurnEvent =
  | { type: 'step'; step: TurnStep; status: 'start' | 'done' | 'failed'; at: number }
  | { type: 'ping'; at: number }
  | { type: 'result'; response: TurnResponse }
  | { type: 'error'; error: TurnErrorCode; status: number };

/**
 * 진행 이벤트의 단계 이름(에이전트 이름). 새 에이전트(취향 기억·예약 링크 등)는 여기에 더하면 화면이 같은 방식으로 보여 줌
 *  router 말 가르기 · concierge 조건 정리 · area 날짜별 지역 · youtube 수집 안 된 여행지 영상 찾아 읽기 · video 넣은 영상 읽기 · scout 장소 후보 · day 시간표 · checker 검수 · budget 예산 · revise 고칠 날 다시 짜기
 */
export type TurnStep = 'router' | 'concierge' | 'area' | 'youtube' | 'video' | 'scout' | 'day' | 'checker' | 'budget' | 'revise';

export const TURN_STREAM_TYPE = 'application/x-ndjson';
/** 서버가 ping을 보내는 간격(ms). 화면은 이 몇 배 동안 아무것도 안 오면 끊긴 것으로 봄 */
export const TURN_PING_MS = 10_000;

/** 오류 코드(HTTP 오류로 오는 것): login_required(401), bad_request(400·404), ai_not_configured·not_configured(503), ai_failed(502·500: 조건 이해 실패, 상태는 그대로) */
export type TurnErrorCode = 'login_required' | 'bad_request' | 'ai_not_configured' | 'not_configured' | 'ai_failed';
