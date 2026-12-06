'use server';

import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/env';
import { isKakaoConfigured, KAKAO_STATE_COOKIE, kakaoAuthorizeUrl } from '@/lib/kakao';
import { requestOrigin } from '@/lib/request-origin';
import { createClient } from '@/lib/supabase/server';

/**
 * 카카오 로그인 시작. 동의 항목은 닉네임·프로필 사진만(결정 20), 이메일은 요청하지 않습니다.
 * 사용자 구분은 카카오 회원번호(ID 토큰의 sub)로 합니다.
 */
export async function signInWithKakao(formData: FormData) {
  if (!isSupabaseConfigured() || !isKakaoConfigured()) redirect('/?login=not-configured');
  const nextParam = String(formData.get('next') ?? '/');
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';
  const state = randomBytes(16).toString('hex');
  const cookieStore = await cookies();
  cookieStore.set(KAKAO_STATE_COOKIE, JSON.stringify({ state, next }), {
    httpOnly: true,
    // 로컬 개발 주소(http://dev.plavel.me:3000)는 https가 아니라 secure 쿠키가 버려집니다.
    secure: process.env.NODE_ENV !== 'development',
    sameSite: 'lax',
    path: '/auth/kakao',
    maxAge: 600,
  });
  redirect(kakaoAuthorizeUrl(await requestOrigin(), state));
}

export async function signOut() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect('/');
}
