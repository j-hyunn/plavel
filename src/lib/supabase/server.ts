import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { publicEnv } from '@/lib/env';

/** 서버 컴포넌트·서버 액션·라우트에서 로그인한 사용자 권한으로 쓰는 Supabase 클라이언트 */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // 서버 컴포넌트에선 쿠키를 쓸 수 없습니다. 세션 갱신은 proxy.ts가 맡습니다.
        }
      },
    },
  });
}
