'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookmarkPlus, Sparkles } from 'lucide-react';
import {
  Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, KakaoLoginButton, SharedTripLayout, Skeleton, toast, type MapKeys,
} from '@/components';
import { emptyConditions } from '@/lib/agent/conditions';
import type { Place } from '@/lib/places/types';
import { tripDates, tripMeta } from '@/lib/trips/format';
import { placeCount, placesToFetch, withFreshPlaces } from '@/lib/trips/saved';
import type { ApiError, SharedTrip, SharedTripSaveResponse, TripPlacesResponse } from '@/lib/types';
import { PlaceDetailPanel, selectedPlace } from '@/app/plan/PlaceDetailPanel';
import { PlanMap, TripResult, useTripView } from '@/app/plan/TripResult';
import { saveSharedAfterLogin } from './actions';

// 보기 전용이라 조건은 쓰지 않음(예산 다시 세기·다른 곳으로 바꾸기가 없음)
const NO_CONDITIONS = emptyConditions();

/**
 * 공유받은 여행 화면(WBS 5.2). 대화 없이 일정·예산·예약 탭과 지도만 보여 줍니다(보기 전용, 로그인 없음).
 * 해외 여행은 구글 장소 이름을 저장하지 않아서(약관) 연 뒤 POST /api/share/:slug/places로 받아 채웁니다.
 * "내 여행에 담기"(5.3): 로그인했으면 POST /api/share/:slug/save 뒤 담은 여행을 열고,
 * 아니면 로그인 창 → 카카오 로그인 → /t/<slug>/save가 바로 담아 엽니다.
 */
export function SharedTripView({
  slug, trip, mapKeys, signedIn, loginConfigured,
}: { slug: string; trip: SharedTrip; mapKeys: MapKeys; signedIn: boolean; loginConfigured: boolean }) {
  const router = useRouter();
  const [loginOpen, setLoginOpen] = useState(false);
  const [saving, setSaving] = useState(false);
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

  // 로그인 뒤 담기가 실패하면 /t/<slug>?save=failed로 돌아옴
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('save') !== 'failed') return;
    toast('일정을 담지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    url.searchParams.delete('save');
    window.history.replaceState(null, '', url.pathname + url.search);
  }, []);

  async function save() {
    if (!signedIn) {
      setLoginOpen(true);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/share/${slug}/save`, { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as SharedTripSaveResponse;
        router.push(`/plan?trip=${data.tripId}`);
        return;
      }
      const code = ((await res.json().catch(() => null)) as ApiError | null)?.error;
      if (code === 'login_required') setLoginOpen(true);
      else if (code === 'not_found') toast('공유가 끝난 일정이라 담을 수 없어요.');
      else toast('일정을 담지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    } catch {
      toast('연결이 끊겨 담지 못했어요. 다시 눌러 주세요.');
    }
    setSaving(false);
  }

  // 제목에 이미 "2박 3일"이 있어(shareTitle) 아래 줄은 날짜만
  const sub = [trip.startDate ? tripDates(trip.startDate, trip.endDate).split(' · ')[0] : null, tripMeta({ travelers: trip.travelers, places: placeCount(plan) })].filter(Boolean).join(' · ');
  const start = (
    <Button asChild size="sm" variant="ghost">
      <Link href="/">
        <Sparkles />
        나도 여행 짜기
      </Link>
    </Button>
  );
  const saveLabel = saving ? '담는 중' : '내 여행에 담기';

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
      actions={
        <>
          {start}
          <Button size="sm" className="max-lg:hidden" onClick={() => void save()} disabled={saving}>
            <BookmarkPlus />
            {saveLabel}
          </Button>
          <Dialog open={loginOpen} onOpenChange={setLoginOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>로그인하고 담기</DialogTitle>
                <DialogDescription>카카오로 로그인하면 이 일정이 바로 내 여행에 담겨요. 담은 일정은 대화로 고칠 수 있어요.</DialogDescription>
              </DialogHeader>
              <form action={saveSharedAfterLogin} className="flex flex-col gap-3">
                <input type="hidden" name="slug" value={slug} />
                <KakaoLoginButton type="submit" disabled={!loginConfigured} className="disabled:cursor-default disabled:opacity-50" />
                <p className="text-center text-caption text-fg-tertiary">닉네임과 프로필 사진만 받아요. 이메일은 받지 않아요.</p>
              </form>
            </DialogContent>
          </Dialog>
        </>
      }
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
      editBar={
        <Button size="lg" className="w-full shadow-lg" onClick={() => void save()} disabled={saving}>
          <BookmarkPlus />
          {saveLabel}
        </Button>
      }
    />
  );
}
