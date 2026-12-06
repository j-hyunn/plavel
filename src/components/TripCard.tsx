import { CalendarDays, Link2, MapPinned } from 'lucide-react';
import { Badge } from './ui/badge';
import { cn } from '@/lib/utils';

export type TripCardProps = {
  /** 예: 도쿄 · 하코네 */
  title: string;
  /** 예: 12월 20일–23일 · 3박 4일 */
  dates: string;
  /** 예: 2명 · 맛집 위주 */
  meta?: string;
  /** 예약이 필요한 항목 중 예약한 수 */
  booked?: { done: number; total: number };
  shared?: boolean;
  /** 지난 여행은 흐리게 */
  past?: boolean;
  onClick?: () => void;
};

/** 홈·내 여행 목록의 여행 하나. 예약 진행 상태를 막대로 보여 줍니다. */
export function TripCard({ title, dates, meta, booked, shared, past, onClick }: TripCardProps) {
  const pct = booked && booked.total ? (booked.done / booked.total) * 100 : 0;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full cursor-pointer flex-col gap-3 rounded-xl bg-surface-raised p-4 text-left shadow-sm transition-[box-shadow,transform] duration-150',
        'hover:-translate-y-px hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dark:border dark:border-line-subtle',
        past && 'opacity-70',
      )}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-fg">
          <MapPinned size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-subtitle text-fg">{title}</span>
            {shared ? <Badge><Link2 />공유 중</Badge> : null}
            {past ? <Badge>다녀옴</Badge> : null}
          </div>
          <span className="inline-flex items-center gap-1 text-secondary text-fg-secondary"><CalendarDays size={14} />{dates}</span>
          {meta ? <span className="text-caption text-fg-tertiary">{meta}</span> : null}
        </div>
      </div>
      {booked ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-caption">
            <span className="text-fg-secondary">예약</span>
            <span className={cn('font-semibold', booked.done === booked.total ? 'text-success-fg' : 'text-fg')}>
              {booked.total}개 중 {booked.done}개 예약함
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
            <div className={cn('h-full rounded-full', booked.done === booked.total ? 'bg-success' : 'bg-primary')} style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : null}
    </button>
  );
}
