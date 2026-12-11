'use client';

import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

export type UsageGaugeProps = {
  /** 남은 횟수. null이면 무제한 */
  remaining: number | null;
  /** 전체 횟수. 예: 5 */
  total?: number;
  /** 무엇의 횟수인지. 기본 "수정" */
  label?: string;
  className?: string;
};

/**
 * 남은 횟수를 작은 원형 게이지 + "3/5회"로 보여 줍니다. 대화 입력창 아래 줄에 붙습니다.
 * 넉넉하면 블루, 20% 이하로 남으면 주황, 다 쓰면 빨강. 마우스를 올리면 풀어 쓴 문장이 뜹니다.
 */
export function UsageGauge({ remaining, total, label = '수정', className }: UsageGaugeProps) {
  const unlimited = remaining === null;
  const ratio = unlimited || !total ? 1 : Math.max(0, Math.min(1, remaining / total));
  const tone = unlimited ? 'ok' : remaining === 0 ? 'out' : ratio <= 0.2 ? 'low' : 'ok';
  const count = unlimited ? '무제한' : `${remaining}${total ? `/${total}` : ''}회`;
  const sentence = unlimited
    ? `${label} 횟수 제한이 없어요`
    : remaining === 0
      ? `${label} 횟수를 다 썼어요`
      : `${label} ${remaining}번 남았어요${total ? ` (전체 ${total}번)` : ''}`;

  // 원 둘레 = 2πr (r=7)
  const r = 7;
  const circumference = 2 * Math.PI * r;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="meter"
            aria-label={sentence}
            aria-valuemin={0}
            aria-valuemax={total ?? undefined}
            aria-valuenow={remaining ?? undefined}
            tabIndex={0}
            className={cn(
              'inline-flex h-8 shrink-0 cursor-default items-center gap-1.5 rounded-full px-2 text-caption tabular-nums transition-colors hover:bg-surface-hover',
              tone === 'out' ? 'text-danger-fg' : tone === 'low' ? 'text-warning-fg' : 'text-fg-secondary',
              className,
            )}
          >
            <svg viewBox="0 0 18 18" className="size-[18px] -rotate-90" aria-hidden>
              <circle cx="9" cy="9" r={r} fill="none" strokeWidth="2.5" className="stroke-line" />
              <circle
                cx="9"
                cy="9"
                r={r}
                fill="none"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - ratio)}
                className={cn(
                  'transition-[stroke-dashoffset] duration-500',
                  tone === 'out' ? 'stroke-danger' : tone === 'low' ? 'stroke-warning' : 'stroke-primary',
                )}
              />
            </svg>
            {count}
          </span>
        </TooltipTrigger>
        <TooltipContent>{sentence}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
