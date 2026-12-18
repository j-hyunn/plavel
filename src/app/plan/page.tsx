import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { chatAi } from '@/lib/agent/ai';
import { isSupabaseConfigured, publicEnv } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import { PlanChat } from './PlanChat';

export const metadata: Metadata = { title: '여행' };

const TRIP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 여행 대화. 주소에 ?trip=<여행 ID>가 있으면 저장한 여행을 다시 열고(5.1), 없으면 새 여행.
 * 조건을 모으고 빠진 것만 칩으로 묻습니다(WBS 3.2). 일정이 나오면 바뀔 때마다 저장됩니다.
 */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  if (isSupabaseConfigured()) {
    const { userId } = await getAuth();
    if (!userId) redirect('/');
  }
  const { trip } = await searchParams;
  const { kakaoJsKey, googleMapsApiKey, googleMapsMapId } = publicEnv;
  return (
    <PlanChat
      key={trip ?? 'new'}
      tripId={trip && TRIP_ID.test(trip) ? trip : null}
      aiReady={chatAi().ready}
      mapKeys={{ kakaoJsKey, googleMapsApiKey, googleMapsMapId }}
    />
  );
}
