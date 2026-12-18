'use client';

import { memo, useMemo, useState, type ReactNode } from 'react';
import { ResultTabs, TripMap, type MapKeys, type MapPoint, type MapRoute, type ResultTab } from '@/components';
import type { PlanDay, TripBudget, TripConditions, TripPlan } from '@/lib/types';
import { BookingResult } from './BookingResult';
import { BudgetResult } from './BudgetResult';
import { PlanResult, StickyHead, placeCardId } from './PlanResult';

/** 결과 칸과 지도가 함께 보는 것: 고른 날과 고른 장소(후보 번호) */
export type TripView = {
  day: number;
  selected: string | null;
  setDay: (day: number) => void;
  setSelected: (id: string | null) => void;
};

/** 처음 펼칠 날: 수정으로 바뀐 첫날 → 장소가 있는 첫날 → 첫날 */
function firstDay(plan: TripPlan, changed: number[]): number {
  return (plan.days.find((d) => changed.includes(d.day)) ?? plan.days.find((d) => d.items.length) ?? plan.days[0]).day;
}

/**
 * 날짜 탭·일정 카드·지도 핀이 같은 날·같은 장소를 보도록 위(PlanChat)에서 들고 있는 상태.
 * 새 일정(version이 바뀜)이 오면 처음 상태(바뀐 날 먼저, 고른 장소 없음)로 돌아갑니다.
 */
export function useTripView(trip: { plan: TripPlan; changed: number[]; version: number } | null): TripView | null {
  const [s, set] = useState<{ version: number; day: number; selected: string | null } | null>(null);
  const cur = !trip ? null : s?.version === trip.version ? s : { version: trip.version, day: firstDay(trip.plan, trip.changed), selected: null };
  const version = cur?.version ?? -1;
  const day = cur?.day ?? 0;
  const selected = cur?.selected ?? null;
  const has = cur != null;
  // 날·장소가 그대로면 같은 객체(결과 화면·지도 memo가 다시 그리지 않게)
  return useMemo(
    () =>
      has
        ? {
            day,
            selected,
            setDay: (d: number) => set({ version, day: d, selected: null }),
            setSelected: (id: string | null) => set({ version, day, selected: id }),
          }
        : null,
    [has, version, day, selected],
  );
}

/**
 * 결과 칸(WBS 4.1 배치): 일정·예산·예약 탭. 일정 탭은 PlanResult(4.3), 예산 탭은 BudgetResult(4.4),
 * 예약 탭은 BookingResult(4.5). onEdit: 결과 안 버튼("실내로 바꾸기")이 대화로 보내는 수정 요청.
 * onBudget: 예산 탭에서 실제 가격을 넣어 다시 센 예산(일정의 plan.budget을 바꿈)
 * memo: 화면 밖에 늘 마운트돼 있어서, 일정·고른 날·장소(view)·콜백이 그대로면 대화 쪽 변화에 다시 그리지 않음(PlanChat이 값을 고정해 넘김)
 */
export const TripResult = memo(function TripResult({
  plan,
  conditions,
  changed,
  view,
  onEdit,
  onBudget,
  busy,
  detail,
}: {
  /** 모바일에서 고른 일정 카드 안에 펼칠 장소 상세 */
  detail?: ReactNode;
  plan: TripPlan;
  conditions: TripConditions;
  changed: number[];
  view: TripView;
  onEdit?: (message: string) => void;
  onBudget?: (budget: TripBudget | null) => void;
  /** 대화가 답을 기다리는 중 */
  busy?: boolean;
}) {
  const [tab, setTab] = useState<ResultTab>('schedule');
  return (
    <div className="flex flex-col gap-4">
      {tab === 'schedule' ? (
        // 일정 탭은 결과 탭과 날짜 탭이 한 덩어리로 위에 붙음
        <PlanResult plan={plan} changed={changed} view={view} onEdit={onEdit} detail={detail} header={<ResultTabs value={tab} onChange={setTab} />} />
      ) : (
        <StickyHead>
          <ResultTabs value={tab} onChange={setTab} />
        </StickyHead>
      )}
      {tab === 'schedule' ? null : tab === 'budget' ? (
        <BudgetResult plan={plan} conditions={conditions} onBudget={onBudget} disabled={busy} />
      ) : (
        <BookingResult plan={plan} canEditPrice={!!onBudget} />
      )}
    </div>
  );
});

/** 그날 핀(번호 순)과 장소 사이 선. 경로 API 선이 있으면 그대로, 없으면 두 장소를 곧게 이은 점선 */
export function dayMapData(day: PlanDay | undefined): { points: MapPoint[]; routes: MapRoute[] } {
  const items = day?.items ?? [];
  const points = items.map((it, i) => ({ id: it.candidateId, order: i + 1, location: it.place.location, label: it.place.name, category: it.place.category }));
  const routes: MapRoute[] = [];
  items.forEach((it, i) => {
    const next = items[i + 1];
    if (!next) return;
    const a = it.place.location;
    const b = next.place.location;
    const path = it.legToNext?.path;
    // 경로 선은 정류장·길에서 시작할 수 있어 양 끝을 장소 핀에 이어 붙임
    routes.push(path?.length ? { path: [a, ...path.map(([lng, lat]) => ({ lat, lng })), b], estimated: false } : { path: [a, b], estimated: true });
  });
  return { points, routes };
}

/** 해외 장소가 하나라도 있으면 구글 지도(구글 장소는 구글 지도 위에만), 아니면 카카오 지도 */
export function mapProviderOf(plan: TripPlan): 'kakao' | 'google' {
  return plan.days.some((d) => d.items.some((it) => it.place.provider === 'google' || !it.place.isDomestic)) ? 'google' : 'kakao';
}

/** 결과 화면 지도(WBS 4.2). 날짜 탭에서 고른 날의 핀과 동선, 핀을 누르면 그 장소 카드로 */
export const PlanMap = memo(function PlanMap({ plan, view, keys }: { plan: TripPlan; view: TripView; keys: MapKeys }) {
  const day = plan.days.find((d) => d.day === view.day);
  const { points, routes } = dayMapData(day);
  return (
    <TripMap
      provider={mapProviderOf(plan)}
      keys={keys}
      points={points}
      routes={routes}
      selectedId={view.selected}
      onSelect={(id) => {
        view.setSelected(id);
        // 목록에서 그 카드가 보이게(날짜 탭 머리에 가리지 않게 scroll-mt)
        document.getElementById(placeCardId(id))?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }}
      emptyText={day?.kind === 'travel' ? '이동하는 날이에요' : undefined}
    />
  );
});
