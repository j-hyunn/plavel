import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { chatAi } from '@/lib/agent/ai';
import { isSupabaseConfigured, publicEnv } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import { AppShell } from '@/screens/AppShell';
import { PlanChat } from './PlanChat';

export const metadata: Metadata = { title: '여행' };

const TRIP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 저장한 여행 다시 열기(5.1): /plan?trip=<여행 ID>. 새 여행은 홈(`/`)이 곧 새 대화라서 ID가 없으면 홈으로 보냄.
 * 조건을 모으고 빠진 것만 칩으로 묻습니다(WBS 3.2). 일정이 나오면 바뀔 때마다 저장됩니다.
 */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  if (isSupabaseConfigured()) {
    const { userId } = await getAuth();
    if (!userId) redirect('/');
  }
  const { trip } = await searchParams;
  if (!trip || !TRIP_ID.test(trip)) redirect('/');
  const { kakaoJsKey, googleMapsApiKey, googleMapsMapId } = publicEnv;
  return (
    <AppShell home={false}>
      <PlanChat key={trip} tripId={trip} aiReady={chatAi().ready} mapKeys={{ kakaoJsKey, googleMapsApiKey, googleMapsMapId }} />
    </AppShell>
  );
}
