'use client';

import * as React from 'react';
import { Collapsible as CollapsiblePrimitive } from 'radix-ui';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * AI가 일하는 과정을 한 줄씩 보여 주는 묶음 (shadcn Trace 구조).
 * 줄(TraceLine) = 아이콘 + 제목 + 설명. 펼칠 내용이 있으면 TraceCollapsible로 감쌉니다.
 * 플래블 대화에서는 Reasoning이 이걸 씁니다.
 */
export function Trace({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="trace" className={cn('flex flex-col gap-1', className)} {...props} />;
}

export type TraceStatus = 'running' | 'warning' | 'error' | 'pending';

/**
 * 한 줄. 상태(status)에 맞춰 제목 시제도 바꿔 씁니다.
 * running: "찾는 중"(제목에 빛이 흐름) · 없음: "찾았어요"(끝남) · warning: 끝났지만 일부를 확인하지 못함(주황)
 * · error: 그 단계가 실패함(빨강) · pending: 아직 안 함(흐림)
 */
export function TraceLine({
  className,
  status,
  ...props
}: React.ComponentProps<'div'> & { status?: TraceStatus }) {
  return (
    <div
      data-slot="trace-line"
      data-status={status}
      className={cn(
        'group/trace-line flex min-h-7 items-center gap-2 text-label text-fg-secondary',
        'data-[status=warning]:text-warning-fg data-[status=error]:text-danger-fg data-[status=pending]:text-fg-placeholder',
        className,
      )}
      {...props}
    />
  );
}

export function TraceIcon({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="trace-icon"
      className={cn(
        'flex size-5 shrink-0 items-center justify-center text-fg-tertiary [&_svg]:size-4',
        'group-data-[status=running]/trace-line:text-primary group-data-[status=warning]/trace-line:text-warning group-data-[status=error]/trace-line:text-danger group-data-[status=pending]/trace-line:text-fg-placeholder',
        className,
      )}
      {...props}
    />
  );
}

export function TraceTitle({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="trace-title"
      className={cn(
        'truncate',
        // 진행 중: 흐린 글자 위로 진한 빛이 왼쪽에서 오른쪽으로 지나감 (움직임 줄이기면 멈춤)
        'group-data-[status=running]/trace-line:bg-[linear-gradient(90deg,var(--text-tertiary)_30%,var(--text-primary)_50%,var(--text-tertiary)_70%)]',
        'group-data-[status=running]/trace-line:bg-[length:200%_100%] group-data-[status=running]/trace-line:bg-clip-text group-data-[status=running]/trace-line:text-transparent',
        'motion-safe:group-data-[status=running]/trace-line:animate-[plavel-shimmer_1.8s_linear_infinite]',
        className,
      )}
      {...props}
    />
  );
}

export function TraceDescription({ className, ...props }: React.ComponentProps<'span'>) {
  return <span data-slot="trace-description" className={cn('shrink-0 text-fg-tertiary', className)} {...props} />;
}

export function TraceCollapsible(props: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root data-slot="trace-collapsible" {...props} />;
}

/** 줄 전체가 버튼. 끝에 열림 표시 화살표가 붙습니다. */
export function TraceCollapsibleTrigger({ className, children, ...props }: React.ComponentProps<typeof CollapsiblePrimitive.Trigger>) {
  return (
    <CollapsiblePrimitive.Trigger
      data-slot="trace-collapsible-trigger"
      className={cn(
        'group/trace-trigger -mx-2 flex w-fit max-w-full cursor-pointer items-center gap-1 rounded-full px-2 transition-colors',
        'hover:bg-surface-hover [&_[data-slot=trace-line]]:min-w-0',
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRight className="size-4 shrink-0 text-fg-tertiary transition-transform duration-200 group-data-[state=open]/trace-trigger:rotate-90" />
    </CollapsiblePrimitive.Trigger>
  );
}

/**
 * 펼친 내용. 왼쪽에 아이콘 줄을 잇는 세로선이 있습니다.
 * keepMounted: 닫혀도 내용을 지우지 않고 숨기기만 합니다(안쪽 단계들의 열림 상태가 남음).
 */
export function TraceCollapsibleContent({
  className,
  children,
  keepMounted,
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Content> & { keepMounted?: boolean }) {
  return (
    <CollapsiblePrimitive.Content
      data-slot="trace-collapsible-content"
      forceMount={keepMounted || undefined}
      className={cn(
        'overflow-hidden',
        keepMounted
          ? 'data-[state=closed]:hidden'
          : 'data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down',
      )}
      {...props}
    >
      <div className={cn('ml-2.5 mt-1 mb-2 border-l-2 border-line-subtle py-1 pl-4 text-secondary text-fg-secondary', className)}>{children}</div>
    </CollapsiblePrimitive.Content>
  );
}
