import type { Place } from '@/lib/places/types';
import type { TripPlan, TripState } from './agent';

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

/** PUT /api/trips/:id: 지금 대화 상태와 대화 글을 저장. 일정 전 대화도 저장하고, 일정은 planned일 때만 덮음 */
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

/**
 * 공유 링크(WBS 5.2, 규칙 docs/plan.md "공유 링크"). 보기 전용이고 로그인 없이 열립니다.
 * POST /api/trips/:id/share: 공유 켜기(이미 켜져 있으면 같은 주소). DELETE: 공유 끄기(주소가 더는 열리지 않음)
 */
export type TripShareResponse = { url: string; slug: string };
export type TripUnshareResponse = { ok: true };

/**
 * GET /api/share/:slug: 공유받은 여행(로그인 없이). 대화·조건 전체·취향은 주지 않고 일정과 목록 칸만.
 * 구글 장소는 저장된 그대로(이름이 빈 채로) 오고, 화면이 POST /api/share/:slug/places(TripPlacesRequest → TripPlacesResponse)로 채웁니다.
 */
export type SharedTrip = {
  /** 예: "도쿄 3박 4일 여행" */
  title: string;
  city: string | null;
  isDomestic: boolean | null;
  startDate: string | null;
  endDate: string | null;
  travelers: number | null;
  plan: TripPlan;
};
export type SharedTripResponse = SharedTrip;

/**
 * POST /api/share/:slug/save: 공유받은 일정을 내 여행에 담기(WBS 5.3, 로그인 필요). 담은 여행은 /plan?trip=<tripId>로 엽니다.
 * copied: 새로 담았으면 true. 본인 여행이거나 이미 담은 여행(지우지 않은)이면 false이고 그 여행 ID
 */
export type SharedTripSaveResponse = { tripId: string; copied: boolean };

/** 오류 코드: login_required(401), bad_request(400), not_found(404), not_configured(503), save_failed·load_failed·delete_failed·share_failed(500) */
export type TripErrorCode = 'login_required' | 'bad_request' | 'not_found' | 'not_configured' | 'save_failed' | 'load_failed' | 'delete_failed' | 'share_failed';
