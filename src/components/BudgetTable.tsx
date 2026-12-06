import type { ReactNode } from 'react';
import { cn } from './cn';
import { Notice } from './Notice';

export type BudgetItem = {
  label: string;
  icon?: ReactNode;
  /** 1인 금액(원) */
  amount: number;
  /** 외화 원래 가격. 예: ¥ 12,000 */
  foreign?: string;
};

export type BudgetTableProps = {
  items: BudgetItem[];
  /** 사용자가 말한 1인 예산(원). 없으면 남은 금액 줄을 숨깁니다 */
  budget?: number;
  /** 예: 2026-12-06 10:00 기준 · 1엔 = 9.1원 */
  asOf?: string;
  /** 예산을 넘었을 때 보여 줄 대안 행동 */
  overAction?: ReactNode;
  className?: string;
};

const won = (n: number) => `₩ ${n.toLocaleString('ko-KR')}`;

/** 예산 탭. 항목별 1인 금액과 합계, 입력 예산 대비 남은 금액. 외화는 원화 옆에 함께 씁니다. */
export function BudgetTable({ items, budget, asOf, overAction, className }: BudgetTableProps) {
  const total = items.reduce((s, i) => s + i.amount, 0);
  const left = budget != null ? budget - total : null;
  const max = Math.max(...items.map((i) => i.amount), 1);
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {left != null && left < 0 ? (
        <Notice kind="warning" title={`예산보다 1인 ${won(-left)} 많아요`} action={overAction}>
          숙소 지역이나 식당을 바꾸면 줄일 수 있어요.
        </Notice>
      ) : null}
      <div className="rounded-xl bg-surface-raised px-4 shadow-sm dark:border dark:border-line-subtle">
        <div className="flex items-baseline justify-between border-b border-line-subtle py-3">
          <span className="text-label text-fg-secondary">1인 기준</span>
          {asOf ? <span className="text-caption text-fg-tertiary">{asOf}</span> : null}
        </div>
        <ul className="divide-y divide-line-subtle">
          {items.map((i) => (
            <li key={i.label} className="flex flex-col gap-2 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-body text-fg [&_svg]:size-4.5 [&_svg]:text-fg-tertiary">
                  {i.icon}
                  {i.label}
                </span>
                <span className="flex flex-col items-end">
                  <span className="text-numeric text-fg whitespace-nowrap">{won(i.amount)}</span>
                  {i.foreign ? <span className="text-caption text-fg-tertiary whitespace-nowrap">{i.foreign}</span> : null}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${(i.amount / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-1 border-t border-line py-3">
          <div className="flex items-center justify-between">
            <span className="text-body-strong text-fg">합계</span>
            <span className="text-numeric text-primary whitespace-nowrap">{won(total)}</span>
          </div>
          {left != null ? (
            <div className="flex items-center justify-between">
              <span className="text-secondary text-fg-secondary">예산 {won(budget!)} 중</span>
              <span className={cn('text-label font-semibold whitespace-nowrap', left < 0 ? 'text-danger-fg' : 'text-success-fg')}>
                {left < 0 ? `${won(-left)} 초과` : `${won(left)} 남음`}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
