'use client';

import { useState } from 'react';
import { Map as MapIcon } from 'lucide-react';
import { EmptyState, ResultTabs, type ResultTab } from '@/components';
import type { TripPlan } from '@/lib/types';
import { PlanResult, StickyHead } from './PlanResult';

/**
 * 결과 칸(WBS 4.1 배치): 일정·예산·예약 탭. 일정 탭은 지금의 PlanResult(4.3에서 다듬음),
 * 예산(4.4)·예약(4.5)은 자리만 잡아 둡니다.
 */
export function TripResult({ plan, changed }: { plan: TripPlan; changed: number[] }) {
  const [tab, setTab] = useState<ResultTab>('schedule');
  return (
    <div className="flex flex-col gap-4">
      {tab === 'schedule' ? (
        // 일정 탭은 결과 탭과 날짜 탭이 한 덩어리로 위에 붙음
        <PlanResult plan={plan} changed={changed} header={<ResultTabs value={tab} onChange={setTab} />} />
      ) : (
        <StickyHead>
          <ResultTabs value={tab} onChange={setTab} />
        </StickyHead>
      )}
      {tab === 'schedule' ? null : tab === 'budget' ? (
        <EmptyState title="예산표를 준비하고 있어요" description="지금은 일정 탭 맨 아래에서 1인 예상 금액을 볼 수 있어요." />
      ) : (
        <EmptyState title="예약 링크를 준비하고 있어요" description="항공권·숙소를 날짜와 도시가 채워진 검색으로 열어 드릴게요." />
      )}
    </div>
  );
}

/** 지도 자리(4.2에서 카카오·구글 지도로 바뀜). 배치 확인용으로 칸만 채웁니다. */
export function MapPlaceholder() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-sunken text-fg-tertiary">
      <MapIcon className="size-8" />
      <span className="text-caption">지도는 곧 보여 드릴게요</span>
    </div>
  );
}
