'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { Button, SharedTripLayout, Skeleton, toast, type MapKeys } from '@/components';
import { emptyConditions } from '@/lib/agent/conditions';
import type { Place } from '@/lib/places/types';
import { tripDates, tripMeta } from '@/lib/trips/format';
import { placeCount, placesToFetch, withFreshPlaces } from '@/lib/trips/saved';
import type { SharedTrip, TripPlacesResponse } from '@/lib/types';
import { PlaceDetailPanel, selectedPlace } from '@/app/plan/PlaceDetailPanel';
import { PlanMap, TripResult, useTripView } from '@/app/plan/TripResult';

// 보기 전용이라 조건은 쓰지 않음(예산 다시 세기·다른 곳으로 바꾸기가 없음)
const NO_CONDITIONS = emptyConditions();

/**
 * 공유받은 여행 화면(WBS 5.2). 대화 없이 일정·예산·예약 탭과 지도만 보여 줍니다(보기 전용, 로그인 없음).
 * 해외 여행은 구글 장소 이름을 저장하지 않아서(약관) 연 뒤 POST /api/share/:slug/places로 받아 채웁니다.
 */
export function SharedTripView({ slug, trip, mapKeys }: { slug: string; trip: SharedTrip; mapKeys: MapKeys }) {
  const [plan, setPlan] = useState(trip.plan);
  const [filling, setFilling] = useState(() => placesToFetch(trip.plan).length > 0);
  const view = useTripView({ plan, changed: [], version: 0 });

  useEffect(() => {
    const ids = placesToFetch(trip.plan);
    if (!ids.length) return;
    let alive = true;
    void (async () => {
      let fresh = new Map<string, Place>();
      let failed = ids.length;
      try {
        const res = await fetch(`/api/share/${slug}/places`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }) });
        if (res.ok) {
          const data = (await res.json()) as TripPlacesResponse;
          fresh = new Map(data.places.map((p) => [p.providerPlaceId, p]));
          failed = data.failed.length;
        }
      } catch {
        // 연결이 끊기면 모두 못 받은 것으로
      }
      if (!alive) return;
      if (failed) toast(`장소 ${failed}곳의 정보를 불러오지 못했어요. 새로 고치면 한 번 더 불러올게요.`);
      setPlan(withFreshPlaces(trip.plan, fresh));
      setFilling(false);
    })();
    return () => {
      alive = false;
    };
  }, [slug, trip.plan]);

  // 제목에 이미 "2박 3일"이 있어(shareTitle) 아래 줄은 날짜만
  const sub = [trip.startDate ? tripDates(trip.startDate, trip.endDate).split(' · ')[0] : null, tripMeta({ travelers: trip.travelers, places: placeCount(plan) })].filter(Boolean).join(' · ');
  const start = (
    <Button asChild size="sm">
      <Link href="/">
        <Sparkles />
        나도 여행 짜기
      </Link>
    </Button>
  );

  return (
    <SharedTripLayout
      header={
        <>
          <Link href="/" aria-label="Plavel 홈" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/plavel-logo.png" alt="Plavel" className="h-6 w-auto" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-subtitle">{trip.title}</h1>
            {sub ? <p className="truncate text-caption text-fg-secondary">{sub}</p> : null}
          </div>
        </>
      }
      actions={<div className="max-lg:hidden">{start}</div>}
      map={view ? <PlanMap plan={plan} view={view} keys={mapKeys} /> : null}
      result={
        filling || !view ? (
          <div className="flex flex-col gap-3" aria-busy>
            <p className="text-secondary text-fg-secondary">장소 정보를 불러오는 중이에요</p>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        ) : (
          <TripResult plan={plan} conditions={NO_CONDITIONS} changed={[]} view={view} detail={selectedPlace(plan, view) ? <PlaceDetailPanel key={view.selected} inline plan={plan} conditions={NO_CONDITIONS} view={view} /> : null} />
        )
      }
      detail={view && !filling && selectedPlace(plan, view) ? <PlaceDetailPanel key={view.selected} plan={plan} conditions={NO_CONDITIONS} view={view} /> : null}
      onCloseDetail={() => view?.setSelected(null)}
      editBar={
        <Button asChild size="lg" className="w-full shadow-lg">
          <Link href="/">
            <Sparkles />
            나도 대화로 여행 짜기
          </Link>
        </Button>
      }
    />
  );
}
