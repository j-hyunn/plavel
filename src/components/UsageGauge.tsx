'use client';

import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

export type UsageGaugeProps = {
  /** 남은 양. 단위는 total과 같으면 무엇이든(원가 원 단위 등). 화면엔 비율(%)만 보입니다 */
  remaining: number;
  /** 전체 양(상품의 수정 게이지 상한) */
  total: number;
  /** 무엇의 게이지인지. 기본 "수정 게이지" */
  label?: string;
  className?: string;
};

/**
 * 남은 수정 게이지를 작은 막대 + "72%"로 보여 줍니다(docs/service/product/pricing.md "수정 게이지").
 * 수정은 횟수가 아니라 실제로 쓴 원가만큼 줄어서 횟수 대신 비율로 보입니다.
 * 넉넉하면 블루, 20% 아래면 주황(PRD: 20% 아래면 알림), 다 쓰면 빨강. 마우스를 올리면 풀어 쓴 문장이 뜹니다.
 */
export function UsageGauge({ remaining, total, label = '수정 게이지', className }: UsageGaugeProps) {
  const ratio = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const percent = Math.round(ratio * 100);
  // 0%로 반올림돼도 조금 남았으면 1%로 보여 줌(남아 있으면 요청을 받음)
  const shown = remaining > 0 && percent === 0 ? 1 : percent;
  const tone = remaining <= 0 ? 'out' : ratio < 0.2 ? 'low' : 'ok';
  const sentence =
    tone === 'out' ? `${label}를 다 썼어요` : tone === 'low' ? `${label}가 ${shown}% 남았어요. 곧 다 써요` : `${label}가 ${shown}% 남았어요`;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="meter"
            aria-label={sentence}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={shown}
            tabIndex={0}
            className={cn(
              'inline-flex h-8 shrink-0 cursor-default items-center gap-2 rounded-full px-2 text-caption tabular-nums transition-colors hover:bg-surface-hover',
              tone === 'out' ? 'text-danger-fg' : tone === 'low' ? 'text-warning-fg' : 'text-fg-secondary',
              className,
            )}
          >
            <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
              <span
                className={cn(
                  'absolute inset-y-0 left-0 rounded-full transition-[width] duration-500',
                  tone === 'out' ? 'bg-danger' : tone === 'low' ? 'bg-warning' : 'bg-primary',
                )}
                style={{ width: `${shown}%` }}
              />
            </span>
            {shown}%
          </span>
        </TooltipTrigger>
        <TooltipContent>{sentence}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
