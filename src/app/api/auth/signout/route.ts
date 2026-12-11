import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient, requestAccessToken } from '@/lib/supabase/server';
import type { ApiError, SignOutResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * 로그아웃. 웹은 로그인 쿠키를 지우고, 앱(Bearer 토큰)은 그 토큰의 세션을 서버에서 끝냅니다.
 * 앱은 이 응답을 받은 뒤 기기에 저장한 토큰도 지웁니다.
 */
export async function POST() {
  if (!isSupabaseConfigured()) return NextResponse.json<SignOutResponse>({ ok: true });

  try {
    const token = await requestAccessToken();
    const { error } = token
      ? await createAdminClient().auth.admin.signOut(token, 'local')
      : await (await createClient()).auth.signOut();
    if (error) throw new Error(error.message);
    return NextResponse.json<SignOutResponse>({ ok: true });
  } catch (e) {
    console.error('[api/auth/signout]', e);
    return NextResponse.json<ApiError>({ error: '로그아웃하지 못했어요.' }, { status: 500 });
  }
}
