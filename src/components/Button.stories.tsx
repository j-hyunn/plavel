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
/** 쓰는 곳별 크기: 큰(52)은 화면당 하나, 기본(44), 작은(36)은 카드·패널 안. */
export const 크기: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span className="text-caption text-fg-tertiary">lg · 52 — 화면당 하나뿐인 주 행동</span>
        <Button size="lg" className="max-w-sm">2,900원 결제하고 시작하기</Button>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-fg-tertiary">md · 44 — 기본: 대화상자·폼·상단 바</span>
        <div className="flex flex-wrap gap-2"><Button variant="secondary">취소</Button><Button>신고하기</Button></div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-fg-tertiary">sm · 36 — 카드·패널·안내 안</span>
        <div className="flex flex-wrap gap-2"><Button size="sm" icon={<ExternalLink />}>예약하기</Button><Button size="sm" variant="secondary">실내로 바꾸기</Button></div>
      </div>
    </div>
  ),
};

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
