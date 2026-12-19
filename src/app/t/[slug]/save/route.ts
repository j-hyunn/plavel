import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { requestOrigin } from '@/lib/request-origin';
import { getAuth } from '@/lib/supabase/server';
import { isShareSlug } from '@/lib/trips/share';
import { saveSharedTrip } from '@/lib/trips/store';
import { SAVE_SHARED_COOKIE } from '../save-cookie';

export const dynamic = 'force-dynamic';

/**
 * 카카오 로그인 → 여기(WBS 5.3 "비로그인은 로그인 뒤 바로 담김"). 공유 화면의 "내 여행에 담기"가 남긴 쿠키가
 * 이 주소와 같을 때만 담고 그 여행(/plan?trip=<ID>)을 엽니다. 쿠키가 없거나(남이 보낸 링크·10분 지남) 로그인이 안 됐으면 공유 화면으로.
 * 담기 자체는 POST /api/share/:slug/save와 같은 saveSharedTrip(웹 로그인 흐름 전용 예외, CLAUDE.md "로직은 서버 API에 둔다").
 */
type Params = { params: Promise<{ slug: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const origin = await requestOrigin();
  const { slug } = await params;
  if (!isShareSlug(slug)) return NextResponse.redirect(`${origin}/`);
  const back = (query = '') => done(NextResponse.redirect(`${origin}/t/${slug}${query}`));
  const done = (res: NextResponse) => {
    res.cookies.delete({ name: SAVE_SHARED_COOKIE, path: `/t/${slug}` });
    return res;
  };

  if (!isSupabaseConfigured() || request.cookies.get(SAVE_SHARED_COOKIE)?.value !== slug) return back();
  const { userId } = await getAuth();
  if (!userId) return back();
  try {
    const out = await saveSharedTrip(userId, slug);
    if (!out) return back();
    return done(NextResponse.redirect(`${origin}/plan?trip=${out.tripId}`));
  } catch (e) {
    console.error('[t/:slug/save]', e);
    return back('?save=failed');
  }
}
