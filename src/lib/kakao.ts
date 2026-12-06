import 'server-only';

/**
 * 카카오 로그인(OpenID Connect)을 직접 시작합니다.
 * Supabase의 기본 카카오 로그인은 이메일(account_email)을 항상 함께 요청해서,
 * 이메일 동의 항목을 끈 앱에선 KOE205 오류가 납니다. 그래서 동의 범위를 우리가 정하고
 * 받은 ID 토큰을 Supabase에 넘겨(signInWithIdToken) 로그인합니다.
 */
export const KAKAO_SCOPES = ['openid', 'profile_nickname', 'profile_image'];
export const KAKAO_STATE_COOKIE = 'plavel_kakao_state';

export function kakaoEnv() {
  return {
    restApiKey: process.env.KAKAO_REST_API_KEY ?? '',
    clientSecret: process.env.KAKAO_CLIENT_SECRET ?? '',
  };
}

export function isKakaoConfigured() {
  const { restApiKey, clientSecret } = kakaoEnv();
  return Boolean(restApiKey && clientSecret);
}

export function kakaoRedirectUri(origin: string) {
  return `${origin}/auth/kakao/callback`;
}

export function kakaoAuthorizeUrl(origin: string, state: string) {
  const url = new URL('https://kauth.kakao.com/oauth/authorize');
  url.searchParams.set('client_id', kakaoEnv().restApiKey);
  url.searchParams.set('redirect_uri', kakaoRedirectUri(origin));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', KAKAO_SCOPES.join(' '));
  url.searchParams.set('state', state);
  return url.toString();
}

/** 받은 코드를 ID 토큰으로 바꿉니다. */
export async function exchangeKakaoCode(origin: string, code: string) {
  const { restApiKey, clientSecret } = kakaoEnv();
  const res = await fetch('https://kauth.kakao.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: restApiKey,
      client_secret: clientSecret,
      redirect_uri: kakaoRedirectUri(origin),
      code,
    }),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.id_token) {
    throw new Error(`카카오 토큰 교환 실패 ${res.status}: ${json.error_code ?? json.error ?? ''} ${json.error_description ?? ''}`);
  }
  return json.id_token as string;
}
