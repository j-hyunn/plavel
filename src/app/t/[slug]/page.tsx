import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { isSupabaseConfigured, publicEnv } from '@/lib/env';
import { isKakaoConfigured } from '@/lib/kakao';
import { getAuth } from '@/lib/supabase/server';
import { isShareSlug, shareDescription } from '@/lib/trips/share';
import { loadSharedTrip } from '@/lib/trips/store';
import { SharedTripView } from './SharedTripView';

/**
 * 공유받은 여행(WBS 5.2, 규칙 docs/plan.md "공유 링크"). 로그인 없이 보기 전용.
 * "내 여행에 담기"(5.3)는 로그인한 사람은 바로, 아니면 카카오 로그인 뒤 바로 담깁니다(docs/plan.md "내 여행에 담기").
 * 서버에서 일정을 읽어 카톡 미리보기용 오픈그래프 태그(제목·설명·그림 opengraph-image)를 넣습니다.
 * 구글 장소 이름은 서버에서 받지 않고(미리보기 봇이 열 때마다 비용이 들지 않게) 화면이 연 뒤 받습니다.
 */
type Props = { params: Promise<{ slug: string }> };

export const dynamic = 'force-dynamic';

// 메타데이터와 화면이 같은 요청에서 한 번만 읽게
const readShared = cache(async (slug: string) => (isSupabaseConfigured() && isShareSlug(slug) ? loadSharedTrip(slug) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const trip = await readShared(slug);
  if (!trip) return { title: '공유가 끝난 여행', robots: { index: false } };
  const description = shareDescription(trip);
  return {
    title: trip.title,
    description,
    // 링크를 받은 사람만 보도록 검색에는 올리지 않음(날짜·인원 같은 여행 정보가 있어서)
    robots: { index: false, follow: false },
    openGraph: { title: trip.title, description, url: `/t/${slug}`, type: 'article', siteName: 'Plavel', locale: 'ko_KR' },
    twitter: { card: 'summary_large_image', title: trip.title, description },
  };
}

export default async function SharedTripPage({ params }: Props) {
  const { slug } = await params;
  const trip = await readShared(slug);
  if (!trip) notFound();
  const { kakaoJsKey, googleMapsApiKey, googleMapsMapId } = publicEnv;
  // "내 여행에 담기"(5.3): 로그인했으면 바로 담고, 아니면 로그인 창을 먼저 띄움
  const { userId } = await getAuth();
  return (
    <SharedTripView
      slug={slug}
      trip={trip}
      mapKeys={{ kakaoJsKey, googleMapsApiKey, googleMapsMapId }}
      signedIn={Boolean(userId)}
      loginConfigured={isKakaoConfigured()}
    />
  );
}
