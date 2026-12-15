'use client';

import type { ReactNode } from 'react';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export type Day = {
  id: string;
  label: string;
  date: string;
  city?: string;
  /** 이름 옆 작은 아이콘(날씨 등). 뜻은 aria-label 있는 요소로 넣습니다 */
  icon?: ReactNode;
};

export type DayTabsProps = {
  days: Day[];
  value: string;
  onChange: (id: string) => void;
  /** '전체' 탭을 붙이면 지도가 날짜별 색으로 바뀝니다 */
  showAll?: boolean;
  className?: string;
};

/** 일정 탭 위 날짜 고르기 (Radix Tabs). 기본은 하루씩 보기, 여러 도시 일주면 도시 이름이 함께 붙습니다. */
export function DayTabs({ days, value, onChange, showAll = false, className }: DayTabsProps) {
  const all = showAll ? [{ id: 'all', label: '전체', date: `${days.length}일` } as Day, ...days] : days;
  return (
    <TabsPrimitive.Root value={value} onValueChange={onChange} className={className}>
      <TabsPrimitive.List aria-label="날짜" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {all.map((d) => (
          <TabsPrimitive.Trigger
            key={d.id}
            value={d.id}
            className={cn(
              'group flex min-w-18 shrink-0 cursor-pointer flex-col items-center rounded-lg border border-line-subtle bg-surface px-3 py-2 text-fg transition-colors duration-150',
              'hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
              'data-[state=active]:border-transparent data-[state=active]:bg-primary data-[state=active]:text-primary-foreground',
            )}
          >
            <span className="flex items-center gap-1 text-label font-semibold whitespace-nowrap [&_svg]:size-3.5">
              {d.label}
              {d.icon}
            </span>
            <span className="text-caption whitespace-nowrap text-fg-tertiary group-data-[state=active]:text-primary-foreground">
              {d.city ? `${d.date} · ${d.city}` : d.date}
            </span>
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}
