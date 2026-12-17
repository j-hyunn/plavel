import type { Meta, StoryObj } from '@storybook/react-vite';
import { LegalFooter } from './LegalFooter';

const meta = { title: '컴포넌트/약관 링크', component: LegalFooter, parameters: { layout: 'padded' } } satisfies Meta<typeof LegalFooter>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 첫 화면·약관 화면 바닥. 개인정보처리방침은 굵게. */
export const 기본: Story = {};
