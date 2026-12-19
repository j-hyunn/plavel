'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { signInWithKakao } from '@/app/auth/actions';
import { isShareSlug } from '@/lib/trips/share';
import { SAVE_SHARED_COOKIE } from './save-cookie';

/**
 * 로그인 안 한 사람이 공유 화면에서 "내 여행에 담기"(WBS 5.3). 담을 주소를 쿠키에 적어 두고 카카오 로그인으로 보냅니다.
 * 로그인이 끝나면 /t/<slug>/save가 쿠키를 확인하고 바로 담아 그 여행을 엽니다.
 * 쿠키를 두는 건 남이 보낸 ".../save" 링크만으로 여행이 담기지 않게(이 버튼을 누른 사람만) 하려는 것입니다.
 * 웹 전용 흐름(카카오 로그인 시작과 같은 예외). 앱은 로그인 뒤 POST /api/share/:slug/save를 부릅니다.
 */
export async function saveSharedAfterLogin(formData: FormData) {
  const slug = formData.get('slug');
  if (!isShareSlug(slug)) redirect('/');
  const cookieStore = await cookies();
  cookieStore.set(SAVE_SHARED_COOKIE, slug, {
    httpOnly: true,
    secure: process.env.NODE_ENV !== 'development',
    sameSite: 'lax',
    path: `/t/${slug}`,
    // 카카오 로그인 state 쿠키와 같은 10분
    maxAge: 600,
  });
  const login = new FormData();
  login.set('next', `/t/${slug}/save`);
  await signInWithKakao(login);
}
