import { createServerClient } from '@supabase/ssr';
import { createClient as createTokenClient } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';
import { publicEnv } from '@/lib/env';

/** `Authorization: Bearer <토큰>` 헤더에서 토큰만 꺼냅니다. 없으면 null. */
export function bearerToken(authorization: string | null | undefined): string | null {
  const match = authorization?.match(/^Bearer\s+(\S+)\s*$/i);
  return match ? match[1] : null;
}

/** 지금 요청의 Bearer 토큰(앱). 웹은 쿠키를 쓰므로 보통 null입니다. */
export async function requestAccessToken(): Promise<string | null> {
  return bearerToken((await headers()).get('authorization'));
}

/**
 * 서버 컴포넌트·서버 액션·라우트에서 로그인한 사용자 권한으로 쓰는 Supabase 클라이언트.
 * 요청에 `Authorization: Bearer <Supabase 액세스 토큰>`이 있으면(앱) 그 토큰으로, 없으면(웹) 쿠키로 접속합니다.
 */
export async function createClient() {
  const token = await requestAccessToken();
  if (token) {
    return createTokenClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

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

/**
 * 로그인한 사용자 확인. Bearer 토큰·쿠키 어느 쪽이든 토큰 서명을 확인한 뒤 사용자 ID를 돌려줍니다.
 * 로그인하지 않았거나 토큰이 틀리면 userId는 null입니다.
 */
export async function getAuth() {
  const accessToken = await requestAccessToken();
  const supabase = await createClient();
  let userId: string | null = null;
  try {
    const { data } = await supabase.auth.getClaims(accessToken ?? undefined);
    userId = data?.claims?.sub ?? null;
  } catch {
    // 형식이 깨진 토큰은 getClaims가 오류를 던집니다. 로그인하지 않은 것으로 봅니다.
  }
  return { supabase, userId, accessToken };
}
