import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Footprints, Star, CirclePlay } from 'lucide-react';
import { PlaceCard } from './PlaceCard';
import { Badge } from './Badge';

const meta = {
  title: '컴포넌트/PlaceCard',
  component: PlaceCard,
  args: { order: 1, name: '센소지', time: '09:30–10:30', meta: '사원 · 아사쿠사' },
  argTypes: { badges: { control: false }, moveToNext: { control: false } },
  decorators: [(S) => <div className="max-w-md"><S /></div>],
} satisfies Meta<typeof PlaceCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 기본: Story = { args: { badges: <Badge tone="success">영업 중</Badge> } };

export const 하루_일정: Story = {
  render: () => {
    const [sel, setSel] = useState(1);
    return (
      <div>
        <PlaceCard order={1} name="센소지" time="09:30–10:30" meta="사원 · 아사쿠사" selected={sel === 1} onClick={() => setSel(1)}
          badges={<><Badge tone="success">영업 중</Badge><Badge tone="accent" icon={<Star fill="currentColor" />}>추천</Badge><Badge tone="primary" icon={<CirclePlay />}>영상 3개</Badge></>}
          moveToNext={<><Footprints />도보 8분</>} />
        <PlaceCard order={2} name="텐동 마사루" time="11:00–12:00" meta="식당 · 1인 2,500엔" selected={sel === 2} onClick={() => setSel(2)}
          badges={<Badge tone="warning">곧 마감</Badge>} moveToNext={<><Footprints />도보 15분</>} />
        <PlaceCard order={3} name="우에노 공원" time="13:30–15:00" meta="공원 · 무료" selected={sel === 3} onClick={() => setSel(3)} />
      </div>
    );
  },
};
