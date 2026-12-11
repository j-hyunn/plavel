/**
 * `/api/` 요청·응답 타입. 웹과 앱(React Native)이 같이 씁니다.
 * 서버 전용 코드(next/*, server-only)를 가져오지 않습니다.
 */

/** 오류 응답 공통 모양 */
export type ApiError = { error: string };

export type Profile = { nickname: string | null; avatarUrl: string | null };

/** GET /api/me: 로그인 여부와 내 프로필 */
export type MeResponse = { signedIn: false; profile: null } | { signedIn: true; profile: Profile | null };

/** POST /api/auth/signout */
export type SignOutResponse = { ok: true };
