import { CalendarRange, ChevronRight } from 'lucide-react';
import { Badge } from './ui/badge';
import { cn } from '@/lib/utils';

export type PlanCardProps = {
  /** 예: 도쿄 여행 일정 */
  title: string;
  /** 예: 12/19(토)–12/20(일) · 1박 2일 */
  dates: string;
  /** 예: 장소 9곳 · 1인 약 45만 원(추정) */
  meta?: string;
  /** 수정으로 바뀐 날 안내. 예: 2일차 바뀜 */
  badge?: string;
  /** 지난 버전이라 열 수 없음(최신 일정만 열림) */
  stale?: boolean;
  onClick?: () => void;
  className?: string;
};

/**
 * 대화 속 일정 카드. 누르면 결과 화면(지도·일정·예산·예약)이 열립니다.
 * 모바일은 화면이 넘어가고, 데스크톱은 오른쪽에서 밀려 나옵니다(TripLayout).
 */
export function PlanCard({ title, dates, meta, badge, stale, onClick, className }: PlanCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={stale}
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 rounded-xl border border-line-subtle bg-surface-raised p-4 text-left shadow-sm transition-[box-shadow,transform] duration-150',
        'hover:-translate-y-px hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'disabled:cursor-default disabled:opacity-60 disabled:shadow-none disabled:hover:translate-y-0',
        className,
      )}
    >
      <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-fg">
        <CalendarRange size={22} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate text-subtitle text-fg">{title}</span>
          {stale ? <Badge>지난 일정</Badge> : badge ? <Badge tone="primary">{badge}</Badge> : null}
        </span>
        <span className="text-secondary text-fg-secondary">{dates}</span>
        {meta ? <span className="text-caption text-fg-tertiary">{meta}</span> : null}
      </span>
      {stale ? null : (
        <span className="inline-flex shrink-0 items-center text-label text-primary">
          <span className="max-sm:sr-only">일정 보기</span>
          <ChevronRight className="size-5" />
        </span>
      )}
    </button>
  );
}
