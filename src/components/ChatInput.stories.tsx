import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChatInput } from './ChatInput';

const meta = { title: '컴포넌트/ChatInput', component: ChatInput, decorators: [(S) => <div className="max-w-content"><S /></div>] } satisfies Meta<typeof ChatInput>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 기본: Story = {};
export const 꺼짐: Story = { args: { disabled: true, placeholder: '일정을 만드는 중이에요' } };
