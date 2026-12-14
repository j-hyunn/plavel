import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Footprints, Star, CirclePlay } from 'lucide-react';
import { PlaceCard } from './PlaceCard';
import { Badge } from './ui/badge';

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

/** 영업시간을 시간표로 못 읽었을 때: 원문을 한 줄로 보여 주고 "방문 전 확인" */
export const 영업시간_원문: Story = {
  args: {
    name: '국립경주박물관',
    meta: '관광지 · 신라 유물을 한곳에서',
    hours: '하절기 10:00~18:00 · 동절기 10:00~17:00 · 쉬는 날: 1월 1일, 설날·추석 당일',
    badges: <Badge tone="outline">방문 전 확인</Badge>,
  },
};

export const 하루_일정: Story = {
  render: () => {
    const [sel, setSel] = useState(1);
    return (
      <div>
        <PlaceCard order={1} name="센소지" time="09:30–10:30" meta="사원 · 아사쿠사" selected={sel === 1} onClick={() => setSel(1)}
          badges={<><Badge tone="success">영업 중</Badge><Badge tone="accent"><Star fill="currentColor" />추천</Badge><Badge tone="primary"><CirclePlay />영상 3개</Badge></>}
          moveToNext={<><Footprints />도보 8분</>} />
        <PlaceCard order={2} name="텐동 마사루" time="11:00–12:00" meta="식당 · 1인 2,500엔" selected={sel === 2} onClick={() => setSel(2)}
          badges={<Badge tone="warning">곧 마감</Badge>} moveToNext={<><Footprints />도보 15분</>} />
        <PlaceCard order={3} name="우에노 공원" time="13:30–15:00" meta="공원 · 무료" selected={sel === 3} onClick={() => setSel(3)} />
      </div>
    );
  },
};
