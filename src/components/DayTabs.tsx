'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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

/** 가장자리 흐림 폭(px). 더 볼 날이 있는 쪽만 흐려짐 */
const FADE = 48;

/**
 * 일정 탭 위 날짜 고르기 (Radix Tabs). 날마다 한 줄짜리 알약("1일차 12/20(토) ☀"), 넘치면 옆으로 밀어 봄(스크롤바 없음).
 * 더 볼 날이 있는 쪽 끝만 흐려져 이어진다는 걸 알 수 있고, 고른 날은 보이는 자리로 옮겨 옵니다.
 * 여러 도시 일주면 도시 이름이 함께 붙습니다.
 */
export function DayTabs({ days, value, onChange, showAll = false, className }: DayTabsProps) {
  const all = showAll ? [{ id: 'all', label: '전체', date: `${days.length}일` } as Day, ...days] : days;
  const listRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdge((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, all.length]);

  // 고른 날이 가려져 있으면 보이는 자리로(지도 핀으로 날이 바뀔 때도).
  // scrollIntoView는 바깥 틀(숨겨 둔 결과 화면의 부모)까지 옆으로 밀어서 쓰지 않고 이 줄만 직접 움직임
  useEffect(() => {
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>('[data-state="active"]');
    if (!list || !el) return;
    const pad = FADE;
    const left = el.offsetLeft - list.offsetLeft;
    const right = left + el.offsetWidth;
    if (left - pad < list.scrollLeft) list.scrollTo({ left: Math.max(0, left - pad), behavior: 'smooth' });
    else if (right + pad > list.scrollLeft + list.clientWidth) list.scrollTo({ left: right + pad - list.clientWidth, behavior: 'smooth' });
  }, [value]);

  const mask = `linear-gradient(to right, ${edge.left ? 'transparent' : 'black'} 0, black ${FADE}px, black calc(100% - ${FADE}px), ${edge.right ? 'transparent' : 'black'} 100%)`;

  return (
    <TabsPrimitive.Root value={value} onValueChange={onChange} className={cn('min-w-0', className)}>
      <TabsPrimitive.List
        ref={listRef}
        aria-label="날짜"
        onScroll={measure}
        style={{ maskImage: mask, WebkitMaskImage: mask }}
        className="flex gap-2 overflow-x-auto overscroll-x-contain scroll-px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {all.map((d) => (
          <TabsPrimitive.Trigger
            key={d.id}
            value={d.id}
            className={cn(
              'group inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line-subtle bg-surface px-3.5 whitespace-nowrap text-fg transition-colors duration-150',
              'hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
              'data-[state=active]:border-transparent data-[state=active]:bg-primary data-[state=active]:text-primary-foreground',
            )}
          >
            <span className="text-label font-semibold">{d.label}</span>
            <span className="text-caption text-fg-tertiary group-data-[state=active]:text-primary-foreground/80">{d.city ? `${d.date} · ${d.city}` : d.date}</span>
            {d.icon ? <span className="inline-flex [&_svg]:size-3.5">{d.icon}</span> : null}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}
