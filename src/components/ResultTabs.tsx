import { Calendar, Map, Ticket, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from './cn';

export type ResultTab = 'schedule' | 'map' | 'budget' | 'booking';

const TABS: Array<{ id: ResultTab; label: string; Icon: LucideIcon }> = [
  { id: 'schedule', label: '일정', Icon: Calendar },
  { id: 'map', label: '지도', Icon: Map },
  { id: 'budget', label: '예산', Icon: Wallet },
  { id: 'booking', label: '예약', Icon: Ticket },
];

export type ResultTabsProps = {
  value: ResultTab;
  onChange: (tab: ResultTab) => void;
  className?: string;
};

/** 여행 결과 화면의 일정·지도·예산·예약 탭. */
export function ResultTabs({ value, onChange, className }: ResultTabsProps) {
  return (
    <div role="tablist" className={cn('flex gap-1 rounded-full bg-surface-sunken p-1', className)}>
      {TABS.map(({ id, label, Icon }) => {
        const on = id === value;
        return (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(id)}
            className={cn(
              'inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full text-label transition-colors duration-150',
              'focus-visible:outline-2 focus-visible:outline-focus',
              on ? 'bg-surface-raised font-semibold text-fg shadow-sm' : 'text-fg-secondary hover:bg-surface-hover hover:text-fg',
            )}
          >
            <Icon size={18} strokeWidth={on ? 2.5 : 2} className={on ? 'text-primary' : undefined} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
