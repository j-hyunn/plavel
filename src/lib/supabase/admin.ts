import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { publicEnv, serverEnv } from '@/lib/env';

/**
 * 서버 전용(비밀 키) Supabase 클라이언트. 접근 규칙(RLS)을 건너뜁니다.
 * 예약 작업·결제 확인처럼 사용자 대신 서버가 해야 하는 일에만 씁니다.
 */
export function createAdminClient() {
  const { supabaseSecretKey } = serverEnv();
  if (!publicEnv.supabaseUrl || !supabaseSecretKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL 또는 SUPABASE_SECRET_KEY가 설정되지 않았습니다.');
  }
  return createClient(publicEnv.supabaseUrl, supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
