import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { chatAi } from '@/lib/agent/ai';
import { isSupabaseConfigured, publicEnv } from '@/lib/env';
import { getAuth } from '@/lib/supabase/server';
import { PlanChat } from './PlanChat';

export const metadata: Metadata = { title: '새 여행' };

/** 새 여행 대화. 조건을 모으고 빠진 것만 칩으로 묻습니다(WBS 3.2). 뼈대·일정은 다음 단계에서 이어 붙습니다. */
export default async function PlanPage() {
  if (isSupabaseConfigured()) {
    const { userId } = await getAuth();
    if (!userId) redirect('/');
  }
  const { kakaoJsKey, googleMapsApiKey, googleMapsMapId } = publicEnv;
  return <PlanChat aiReady={chatAi().ready} mapKeys={{ kakaoJsKey, googleMapsApiKey, googleMapsMapId }} />;
}
