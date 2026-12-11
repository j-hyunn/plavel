import type { ReactNode } from 'react';
import { CalendarDays, Plane, TrainFront, Users, Wallet } from 'lucide-react';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

export type ConditionBarProps = {
  /** 예: 12/20–12/23 (3박 4일) */
  dates?: string;
  /** 예: 2명 */
  people?: string;
  /** 예: 1인 70만 원 */
  budget?: string;
  /** 예: 항공권 있음. 비행기를 안 타는 국내 여행이면 "KTX"처럼 가는 수단 */
  flight?: string;
  /** false면 넷째 칸을 항공권 대신 "이동"(기차 아이콘)으로 보여 줍니다. 기본 true */
  flightTrip?: boolean;
  /** 항목을 누르면 그 조건을 고치는 대화로 이어집니다 */
  onEdit?: (field: 'dates' | 'people' | 'budget' | 'flight') => void;
  className?: string;
};

/** 대화 화면 위에 붙는 조건 요약 바. 아직 모르는 조건은 "미정"으로 흐리게 보입니다. */
export function ConditionBar({ dates, people, budget, flight, flightTrip = true, onEdit, className }: ConditionBarProps) {
  const items: Array<{ id: 'dates' | 'people' | 'budget' | 'flight'; icon: ReactNode; value?: string; label: string }> = [
    { id: 'dates', icon: <CalendarDays />, value: dates, label: '날짜' },
    { id: 'people', icon: <Users />, value: people, label: '인원' },
    { id: 'budget', icon: <Wallet />, value: budget, label: '예산' },
    { id: 'flight', icon: flightTrip ? <Plane /> : <TrainFront />, value: flight, label: flightTrip ? '항공권' : '이동' },
  ];
  return (
    <div className={cn('flex gap-1 overflow-x-auto rounded-full border border-line-subtle bg-surface p-1 [scrollbar-width:none]', className)}>
      {items.map(({ id, icon, value, label }) => (
        <Button
          key={id}
          variant="ghost"
          size="sm"
          aria-label={`${label}: ${value ?? '미정'}, 고치기`}
          onClick={() => onEdit?.(id)}
          className={cn('shrink-0 gap-1.5 px-3 font-normal [&_svg]:size-4', value ? 'text-fg [&_svg]:text-primary' : 'text-fg-placeholder')}
        >
          {icon}
          {value ?? `${label} 미정`}
        </Button>
      ))}
    </div>
  );
}
