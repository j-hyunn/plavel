import { NextResponse, type NextRequest } from 'next/server';
import { exchangeKakaoCode, KAKAO_STATE_COOKIE } from '@/lib/kakao';
import { requestOrigin } from '@/lib/request-origin';
import { createClient } from '@/lib/supabase/server';

/** 카카오 → 여기. 코드를 ID 토큰으로 바꾸고 Supabase 로그인 세션을 만듭니다. */
export async function GET(request: NextRequest) {
  const origin = await requestOrigin();
  const fail = (reason: string) => {
    console.error('[kakao login]', reason);
    const res = NextResponse.redirect(`${origin}/auth/error`);
    res.cookies.delete({ name: KAKAO_STATE_COOKIE, path: '/auth/kakao' });
    return res;
  };

  const { searchParams } = request.nextUrl;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  if (searchParams.get('error')) return fail(`카카오 거절: ${searchParams.get('error')} ${searchParams.get('error_description') ?? ''}`);

  let saved: { state?: string; next?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get(KAKAO_STATE_COOKIE)?.value ?? '{}');
  } catch {
    // 무시
  }
  if (!code || !state || state !== saved.state) return fail('state 불일치 또는 코드 없음');

  try {
    const idToken = await exchangeKakaoCode(origin, code);
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'kakao', token: idToken });
    if (error) return fail(`Supabase 로그인 실패: ${error.message}`);
  } catch (e) {
    return fail(String(e));
  }

  const next = saved.next?.startsWith('/') && !saved.next.startsWith('//') ? saved.next : '/';
  const res = NextResponse.redirect(`${origin}${next}`);
  res.cookies.delete({ name: KAKAO_STATE_COOKIE, path: '/auth/kakao' });
  return res;
}
