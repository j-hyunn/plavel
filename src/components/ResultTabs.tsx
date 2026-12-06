'use client';

import { Calendar, Ticket, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

export type ResultTab = 'schedule' | 'budget' | 'booking';

const TABS: Array<{ id: ResultTab; label: string; Icon: LucideIcon }> = [
  { id: 'schedule', label: '일정', Icon: Calendar },
  { id: 'budget', label: '예산', Icon: Wallet },
  { id: 'booking', label: '예약', Icon: Ticket },
];

export type ResultTabsProps = {
  value: ResultTab;
  onChange: (tab: ResultTab) => void;
  className?: string;
};

/** 여행 결과 화면의 일정·예산·예약 탭. 지도는 탭이 아니라 늘 화면에 떠 있습니다(모바일 위, 데스크톱 오른쪽). */
export function ResultTabs({ value, onChange, className }: ResultTabsProps) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as ResultTab)} className={className}>
      <TabsList aria-label="결과">
        {TABS.map(({ id, label, Icon }) => (
          <TabsTrigger key={id} value={id}>
            <Icon />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
