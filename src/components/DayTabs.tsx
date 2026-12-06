import { cn } from './cn';

export type Day = { id: string; label: string; date: string; city?: string };

export type DayTabsProps = {
  days: Day[];
  value: string;
  onChange: (id: string) => void;
  /** '전체' 탭을 붙이면 지도가 날짜별 색으로 바뀝니다 */
  showAll?: boolean;
  className?: string;
};

/** 일정 탭 위 날짜 고르기. 기본은 하루씩 보기, 여러 도시 일주면 도시 이름이 함께 붙습니다. */
export function DayTabs({ days, value, onChange, showAll = false, className }: DayTabsProps) {
  const all = showAll ? [{ id: 'all', label: '전체', date: `${days.length}일` } as Day, ...days] : days;
  return (
    <div role="tablist" aria-label="날짜" className={cn('flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]', className)}>
      {all.map((d) => {
        const on = d.id === value;
        return (
          <button
            key={d.id}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(d.id)}
            className={cn(
              'flex min-w-18 shrink-0 cursor-pointer flex-col items-center rounded-lg border px-3 py-2 transition-colors duration-150',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
              on ? 'border-transparent bg-primary text-on-primary' : 'border-line-subtle bg-surface text-fg hover:bg-surface-hover',
            )}
          >
            <span className="text-label font-semibold whitespace-nowrap">{d.label}</span>
            <span className={cn('text-caption whitespace-nowrap', on ? 'text-on-primary' : 'text-fg-tertiary')}>
              {d.city ? `${d.date} · ${d.city}` : d.date}
            </span>
          </button>
        );
      })}
    </div>
  );
}
