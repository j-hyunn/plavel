import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { PanelLeft } from 'lucide-react';
import type { TripSummary } from '@/lib/types';
import { AppSidebar } from './AppSidebar';
import { Button } from './ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './ui/sheet';

const meta = { title: '컴포넌트/사이드바 AppSidebar', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const trip = (id: string, title: string, startDate: string, endDate: string, extra: Partial<TripSummary> = {}): TripSummary => ({
  id, title, destinations: [title.split(' ')[0]], isDomestic: false, startDate, endDate, travelers: 2, places: 12, shared: false, createdAt: `${startDate}T00:00:00Z`, ...extra,
});

const TRIPS: TripSummary[] = [
  trip('a', '도쿄 2박 3일 여행', '2026-12-26', '2026-12-28', { shared: true }),
  trip('b', '제주 3박 4일 여행', '2027-01-15', '2027-01-18', { isDomestic: true }),
  trip('c', '오사카 여행', '2027-02-10', '2027-02-12'),
  trip('d', '부산 1박 2일 여행', '2026-11-01', '2026-11-02', { isDomestic: true }),
];

const noop = () => {};
const base = { onNew: noop, onOpen: noop, onDelete: noop, onSignOut: noop, profile: { nickname: '제현' } };

/** 데스크톱: 화면 왼쪽에 떠 있는 사이드바(가장자리 8 띄운 둥근 카드)(w-nav 260). 열린 여행은 강조, 줄에 마우스를 올리면 메뉴(여행 지우기). */
export const 데스크톱: Story = {
  render: () => {
    const [current, setCurrent] = useState<string | null>('a');
    return (
      <div className="flex h-[640px] bg-bg">
        <div className="w-nav py-2 pl-2">
          <div className="h-full overflow-hidden rounded-xl border border-line-subtle shadow-md">
            <AppSidebar {...base} trips={TRIPS} currentId={current} onOpen={setCurrent} onNew={() => setCurrent(null)} />
          </div>
        </div>
        <div className="flex-1 p-6 text-secondary text-fg-tertiary">{current ? `${current} 여행 대화` : '새 여행 대화'}</div>
      </div>
    );
  },
};

/** 모바일: 상단 바 왼쪽 사이드바 버튼을 누르면 왼쪽에서 시트로 열림. */
export const 모바일_시트: Story = {
  parameters: { viewport: { defaultViewport: 'mobile' } },
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div className="h-[640px] bg-bg">
        <header className="flex h-header items-center gap-2 border-b border-line-subtle bg-surface px-3">
          <Button variant="ghost" size="icon" aria-label="메뉴 열기" onClick={() => setOpen(true)}>
            <PanelLeft />
          </Button>
          <h1 className="text-subtitle">새 여행</h1>
        </header>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent>
            <SheetTitle className="sr-only">메뉴</SheetTitle>
            <SheetDescription className="sr-only">새 여행을 시작하거나 지난 여행을 열어요.</SheetDescription>
            <AppSidebar {...base} trips={TRIPS} currentId="b" onClose={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
      </div>
    );
  },
};

/** 불러오는 중 · 빈 목록 · 못 불러옴 */
export const 상태: Story = {
  render: () => (
    <div className="flex h-[480px] gap-4 bg-bg">
      {([null, [], 'failed'] as const).map((t, i) => (
        <div key={i} className="w-nav border-r border-line-subtle">
          <AppSidebar {...base} trips={t as TripSummary[] | null | 'failed'} />
        </div>
      ))}
    </div>
  ),
};
