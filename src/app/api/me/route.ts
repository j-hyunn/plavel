import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getProfile } from '@/lib/profile';
import { getAuth } from '@/lib/supabase/server';
import type { ApiError, MeResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** 로그인 여부와 내 프로필. 웹은 쿠키, 앱은 `Authorization: Bearer <Supabase 액세스 토큰>`. */
export async function GET() {
  const signedOut: MeResponse = { signedIn: false, profile: null };
  if (!isSupabaseConfigured()) return NextResponse.json(signedOut);

  const { supabase, userId } = await getAuth();
  if (!userId) return NextResponse.json(signedOut);

  try {
    const profile = await getProfile(supabase, userId);
    return NextResponse.json<MeResponse>({ signedIn: true, profile });
  } catch (e) {
    console.error('[api/me]', e);
    return NextResponse.json<ApiError>({ error: '프로필을 불러오지 못했어요.' }, { status: 500 });
  }
}
