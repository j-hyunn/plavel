import type { ReactNode } from 'react';
import { CalendarDays, Plane, Users, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ConditionBarProps = {
  /** 예: 12/20–12/23 (3박 4일) */
  dates?: string;
  /** 예: 2명 */
  people?: string;
  /** 예: 1인 70만 원 */
  budget?: string;
  /** 예: 항공권 있음 */
  flight?: string;
  /** 항목을 누르면 그 조건을 고치는 대화로 이어집니다 */
  onEdit?: (field: 'dates' | 'people' | 'budget' | 'flight') => void;
  className?: string;
};

/** 대화 화면 위에 붙는 조건 요약 바. 아직 모르는 조건은 "미정"으로 흐리게 보입니다. */
export function ConditionBar({ dates, people, budget, flight, onEdit, className }: ConditionBarProps) {
  const items: Array<{ id: 'dates' | 'people' | 'budget' | 'flight'; icon: ReactNode; value?: string; label: string }> = [
    { id: 'dates', icon: <CalendarDays />, value: dates, label: '날짜' },
    { id: 'people', icon: <Users />, value: people, label: '인원' },
    { id: 'budget', icon: <Wallet />, value: budget, label: '예산' },
    { id: 'flight', icon: <Plane />, value: flight, label: '항공권' },
  ];
  return (
    <div className={cn('flex gap-1 overflow-x-auto rounded-full border border-line-subtle bg-surface p-1 [scrollbar-width:none]', className)}>
      {items.map(({ id, icon, value, label }) => (
        <button
          key={id}
          type="button"
          aria-label={`${label}: ${value ?? '미정'}, 고치기`}
          onClick={() => onEdit?.(id)}
          className={cn(
            'inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-label whitespace-nowrap transition-colors duration-150',
            'hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus [&_svg]:size-4',
            value ? 'text-fg [&_svg]:text-primary' : 'text-fg-placeholder',
          )}
        >
          {icon}
          {value ?? `${label} 미정`}
        </button>
      ))}
    </div>
  );
}
