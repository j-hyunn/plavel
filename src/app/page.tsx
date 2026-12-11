import { isSupabaseConfigured } from '@/lib/env';
import { isKakaoConfigured } from '@/lib/kakao';
import { HomeScreen } from '@/screens/HomeScreen';

export default async function Home({ searchParams }: { searchParams: Promise<{ login?: string }> }) {
  const { login } = await searchParams;
  return (
    <HomeScreen
      loginConfigured={isSupabaseConfigured() && isKakaoConfigured()}
      notConfiguredNotice={login === 'not-configured'}
    />
  );
}
