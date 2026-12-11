import type { SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '@/lib/types';

/** 사용자 프로필(닉네임·프로필 사진). 행이 없으면 null. */
export async function getProfile(supabase: SupabaseClient, userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('nickname, avatar_url').eq('id', userId).maybeSingle();
  if (error) throw new Error(`프로필 조회 실패: ${error.message}`);
  return data ? { nickname: data.nickname, avatarUrl: data.avatar_url } : null;
}
