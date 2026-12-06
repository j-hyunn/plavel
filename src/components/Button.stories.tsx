import type { Meta, StoryObj } from '@storybook/react-vite';
import { ExternalLink, Share2 } from 'lucide-react';
import { Button } from './Button';

const meta = {
  title: '컴포넌트/Button',
  component: Button,
  args: { children: '일정 만들기', variant: 'primary', size: 'md', disabled: false },
  argTypes: { icon: { control: false } },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {};
export const Secondary: Story = { args: { variant: 'secondary', children: '공유하기', icon: <Share2 /> } };
export const Ghost: Story = { args: { variant: 'ghost', children: '다시 짜기' } };
export const Disabled: Story = { args: { disabled: true } };
export const 모두: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button>일정 만들기</Button>
        <Button variant="secondary" icon={<Share2 />}>공유하기</Button>
        <Button variant="ghost">다시 짜기</Button>
        <Button disabled>일정 만들기</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" icon={<ExternalLink />}>예약하러 가기</Button>
        <Button size="sm" variant="secondary">지도에서 보기</Button>
      </div>
    </div>
  ),
};
