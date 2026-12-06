import type { Meta, StoryObj } from '@storybook/react-vite';
import { Utensils, CirclePlay } from 'lucide-react';
import { AiMessage, UserMessage } from './ChatMessage';
import { Badge } from './Badge';

const meta = { title: '컴포넌트/ChatMessage', component: AiMessage, args: { children: null } } satisfies Meta<typeof AiMessage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 대화: Story = {
  render: () => (
    <div className="flex max-w-content flex-col gap-5">
      <UserMessage>12월 20일부터 3박 4일 도쿄, 둘이서 맛집 위주로!</UserMessage>
      <AiMessage>
        <p>좋아요. 첫날은 아사쿠사에서 시작해 우에노로 넘어가는 동선을 짰어요. 이동은 모두 도보와 지하철 20분 안쪽이에요.</p>
        <button type="button" className="flex cursor-pointer items-center gap-3 rounded-xl bg-surface-raised p-4 text-left shadow-sm transition-[box-shadow,transform] hover:-translate-y-px hover:shadow-md dark:border dark:border-line-subtle">
          <span className="inline-flex size-12 items-center justify-center rounded-md bg-primary-soft text-primary"><Utensils size={24} /></span>
          <span className="flex flex-1 flex-col"><span className="text-body-strong">텐동 마사루</span><span className="text-secondary text-fg-tertiary">1일차 점심 · 아사쿠사</span></span>
          <Badge tone="primary" icon={<CirclePlay />}>영상</Badge>
        </button>
      </AiMessage>
    </div>
  ),
};
