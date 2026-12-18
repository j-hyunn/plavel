import { isSupabaseConfigured, publicEnv } from '@/lib/env';
import { chatAi } from '@/lib/agent/ai';
import { isKakaoConfigured } from '@/lib/kakao';
import { getAuth } from '@/lib/supabase/server';
import { AppShell } from '@/screens/AppShell';
import { HomeScreen } from '@/screens/HomeScreen';
import { PlanChat } from './plan/PlanChat';

/**
 * 첫 화면. 로그인했으면 곧바로 새 여행 대화(지난 여행은 왼쪽 사이드바), 아니면 소개와 카카오 로그인.
 */
export default async function Home({ searchParams }: { searchParams: Promise<{ login?: string }> }) {
  const { userId } = isSupabaseConfigured() ? await getAuth() : { userId: null };
  if (userId) {
    const { kakaoJsKey, googleMapsApiKey, googleMapsMapId } = publicEnv;
    return (
      <AppShell home>
        <PlanChat tripId={null} aiReady={chatAi().ready} mapKeys={{ kakaoJsKey, googleMapsApiKey, googleMapsMapId }} />
      </AppShell>
    );
  }
  const { login } = await searchParams;
  return <HomeScreen loginConfigured={isSupabaseConfigured() && isKakaoConfigured()} notConfiguredNotice={login === 'not-configured'} />;
}
