import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChatInput } from './ChatInput';

const meta = { title: '컴포넌트/ChatInput', component: ChatInput, decorators: [(S) => <div className="max-w-content"><S /></div>] } satisfies Meta<typeof ChatInput>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 첫 대화: 입력칸 + 보내기. Enter로 보내고 Shift+Enter로 줄바꿈 */
export const 기본: Story = {};

/** 결과 화면 수정 요청: 아래 줄 왼쪽에 남은 수정 게이지(%) */
export const 사용_게이지: Story = { args: { placeholder: '바꾸고 싶은 점을 말해 주세요', usage: { remaining: 720, total: 1000 } } };

/** 20% 아래(주황) · 다 씀(빨강, 입력 막힘) */
export const 게이지_상태: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <ChatInput placeholder="바꾸고 싶은 점을 말해 주세요" usage={{ remaining: 150, total: 1000 }} />
      <ChatInput placeholder="수정 게이지를 다 썼어요" usage={{ remaining: 0, total: 1000 }} disabled />
    </div>
  ),
};

export const 답_기다리는_중: Story = { args: { busy: true } };
export const 꺼짐: Story = { args: { disabled: true, placeholder: '일정을 만드는 중이에요' } };
