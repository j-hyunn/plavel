import { cn } from '@/lib/utils';

export type DaySkeletonDay = {
  day: number;
  /** YYYY-MM-DD */
  date: string;
  weekday: string;
  /** travel이면 이동만 하는 날(흐리게) */
  kind: 'full' | 'half' | 'evening' | 'travel';
  areas: string[];
};

export type DaySkeletonProps = {
  days: DaySkeletonDay[];
  className?: string;
};

const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/**
 * 날짜별 지역 뼈대 (WBS 3.3). 일정 짜기 진행 표시(ChainOfThought)의 "지역 묶기" 단계를 펼치면 보이는 짧은 목록.
 * 날마다 한 줄, 지역 이름만. 자세한 내용(장소·시간·숙소)은 곧 이어지는 일정 결과에서 봅니다. 이동만 하는 날은 흐리게.
 */
export function DaySkeleton({ days, className }: DaySkeletonProps) {
  return (
    <ol className={cn('flex flex-col gap-1 py-1', className)}>
      {days.map((d) => (
        <li key={d.day} className={cn('flex gap-3 text-label', d.kind === 'travel' ? 'text-fg-tertiary' : 'text-fg-secondary')}>
          <span className="w-24 shrink-0 tabular-nums">
            {d.day}일차 {md(d.date)}({d.weekday})
          </span>
          <span className="min-w-0">{d.kind === 'travel' ? '이동' : d.areas.join(' · ')}</span>
        </li>
      ))}
    </ol>
  );
}
