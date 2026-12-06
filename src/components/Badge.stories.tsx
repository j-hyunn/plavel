import type { Meta, StoryObj } from '@storybook/react-vite';
import { Star, CirclePlay } from 'lucide-react';
import { Badge } from './Badge';

const meta = { title: '컴포넌트/Badge', component: Badge, args: { children: '추천', tone: 'accent' }, argTypes: { icon: { control: false } } } satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 기본: Story = {};
export const 모두: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge tone="accent" icon={<Star fill="currentColor" />}>추천</Badge>
      <Badge tone="primary" icon={<CirclePlay />}>영상 속 장소</Badge>
      <Badge tone="success">영업 중</Badge>
      <Badge tone="warning">곧 마감</Badge>
      <Badge tone="danger">휴무일</Badge>
      <Badge>도보 12분</Badge>
    </div>
  ),
};
