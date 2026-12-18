import type { Place } from '@/lib/places/types';
import type { TripState } from './agent';

/**
 * 내 여행 목록·일정 저장과 다시 열기(WBS 5.1) 요청·응답 타입. 웹과 앱이 같이 씁니다.
 * 규칙은 docs/plan.md "일정 저장과 다시 열기".
 */

/** 목록의 여행 하나 */
export type TripSummary = {
  id: string;
  title: string;
  /** 예: ["도쿄"] */
  destinations: string[];
  isDomestic: boolean | null;
  /** YYYY-MM-DD */
  startDate: string | null;
  endDate: string | null;
  travelers: number | null;
  /** 일정에 들어간 장소 수 */
  places: number;
  shared: boolean;
  createdAt: string;
};

/** GET /api/trips: 일정이 있는 내 여행, 최신순 */
export type TripListResponse = { trips: TripSummary[] };

/**
 * 저장하는 대화 글. 일정 카드는 일정 내용 대신 자리만(plan: true) 남기고, 다시 열면 저장된 일정 하나로 그립니다.
 * 칩 질문·확인 카드처럼 그때만 누를 수 있던 것은 글만 남깁니다.
 */
export type SavedChatMessage =
  | { role: 'user'; text: string }
  | { role: 'ai'; text: string; plan?: boolean; changed?: number[] };

/** PUT /api/trips/:id: 지금 대화 상태와 대화 글을 저장. 일정이 있는 여행만 */
export type TripSaveRequest = { state: TripState; chat: SavedChatMessage[] };
export type TripSaveResponse = { ok: true; savedAt: string };

/**
 * GET /api/trips/:id: 저장한 여행 다시 열기. 구글을 부르지 않아 구글 장소는 이름이 빈 채로 옵니다.
 * 화면은 일정 카드를 처음 열 때(또는 수정 말을 보내기 전) POST /api/trips/:id/places로 채웁니다.
 */
export type TripLoadResponse = { title: string; state: TripState; chat: SavedChatMessage[] };

/**
 * POST /api/trips/:id/places { ids }: 그 여행 일정에 저장된 구글 장소의 상세(이름·평점·영업시간)를 새로 받음.
 * 그 여행에 없는 ID는 무시. failed는 받지 못한 ID(다음에 다시 시도)
 */
export type TripPlacesRequest = { ids: string[] };
export type TripPlacesResponse = { places: Place[]; failed: string[] };

/** DELETE /api/trips/:id: 여행 지우기(대화·조건·일정을 지우고 목록에서 뺌, 되돌릴 수 없음) */
export type TripDeleteResponse = { ok: true };

/** 오류 코드: login_required(401), bad_request(400), not_found(404), not_configured(503), save_failed·load_failed·delete_failed(500) */
export type TripErrorCode = 'login_required' | 'bad_request' | 'not_found' | 'not_configured' | 'save_failed' | 'load_failed' | 'delete_failed';
