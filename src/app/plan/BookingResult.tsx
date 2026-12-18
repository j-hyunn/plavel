'use client';

import { BookingSearch, EmptyState } from '@/components';
import { formatWon } from '@/lib/agent/conditions';
import type { BookingItem, TripPlan } from '@/lib/types';

/** 예산 탭의 같은 항목 1인 금액(보여 주기만). 빠졌거나 0이면 없음 */
function priceOf(plan: TripPlan, item: BookingItem): string | undefined {
  const line = item.budgetKey ? plan.budget?.lines.find((l) => l.key === item.budgetKey) : undefined;
  if (!line || line.excluded || !line.perPersonKrw) return undefined;
  const real = plan.budget?.override?.[line.key] != null;
  return `1인 ${real ? '' : '약 '}${formatWon(Math.round(line.perPersonKrw / 1000) * 1000)}${real ? ' (넣은 가격)' : ''}`;
}

/**
 * 결과 칸 예약 탭(WBS 4.5, 결정 12). 항공·숙소·KTX·투어를 예약 사이트의 검색 결과(날짜·도시·인원이 채워진)로 엽니다.
 * 링크는 서버가 일정과 함께 만든 plan.booking을 그대로 씀(화면은 보여 주기만).
 * canEditPrice: 예산 탭에서 실제 가격을 넣을 수 있는지(공유 보기는 못 넣어서 그 안내를 뺌)
 */
export function BookingResult({ plan, canEditPrice = false }: { plan: TripPlan; canEditPrice?: boolean }) {
  const items = plan.booking?.items ?? [];
  if (!items.length) return <EmptyState title="예약 링크가 아직 없어요" description="일정을 다시 받으면 항공권·숙소 검색 링크가 생겨요." />;
  return (
    <div className="flex flex-col gap-3">
      {items.map((it) => (
        <BookingSearch
          key={it.kind}
          kind={it.kind}
          title={it.title}
          meta={it.meta}
          price={priceOf(plan, it)}
          note={it.note ?? undefined}
          links={it.sites.map((s) => ({ name: s.name, href: s.url, prefilled: s.prefilled }))}
        />
      ))}
      <p className="text-caption text-fg-tertiary">
        예약은 각 사이트에서 직접 해요. 금액은 예산 탭의 1인 추정이라 사이트 가격과 다를 수 있어요.
        {canEditPrice ? ' 사이트에서 본 실제 가격을 예산 탭에 넣으면 예산을 다시 셀게요.' : ''}
      </p>
    </div>
  );
}
