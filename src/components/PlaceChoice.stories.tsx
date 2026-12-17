import type { Meta, StoryObj } from '@storybook/react-vite';
import { CirclePlay } from 'lucide-react';
import { PlaceChoice } from './PlaceChoice';
import { Badge } from './ui/badge';

const meta = {
  title: '컴포넌트/PlaceChoice',
  component: PlaceChoice,
  args: { name: '경주 국수', time: '12:00–13:00', meta: '평점 4.5 국수, 앞 장소에서 걸어서 5분' },
  argTypes: { badges: { control: false } },
  decorators: [(S) => <div className="max-w-sm"><S /></div>],
} satisfies Meta<typeof PlaceChoice>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 기본: Story = {};

export const 영상에_나온_곳: Story = { args: { name: '아메요코 시장', meta: '영상 7개에 나온 시장, 식사 뒤 걸어서 6분', badges: <Badge tone="primary"><CirclePlay />영상 7개</Badge> } };

export const 누를_수_없음: Story = { args: { disabled: true } };
