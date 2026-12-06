'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isSupabaseConfigured, publicEnv } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

/** 요청이 들어온 주소(미리보기 주소·plavel.me·localhost 모두)를 기준으로 돌아올 곳을 정합니다. */
async function originFromRequest() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
  return host ? `${proto}://${host}` : publicEnv.siteUrl || 'http://localhost:3000';
}

/**
 * 카카오 로그인 시작. 동의 항목은 닉네임·프로필 사진만(결정 20). 이메일은 받지 않습니다.
 * 사용자 구분은 카카오 회원번호(동의 항목이 아님, 항상 옴)로 합니다.
 */
export async function signInWithKakao(formData: FormData) {
  if (!isSupabaseConfigured()) redirect('/?login=not-configured');
  const next = String(formData.get('next') ?? '/');
  const supabase = await createClient();
  const origin = await originFromRequest();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'kakao',
    options: {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next.startsWith('/') ? next : '/')}`,
      scopes: 'profile_nickname profile_image',
    },
  });
  if (error || !data.url) redirect('/auth/error');
  redirect(data.url);
}

export async function signOut() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect('/');
}
