import type { Meta, StoryObj } from '@storybook/react-vite';
import { UsageGauge } from './UsageGauge';

const meta = { title: '컴포넌트/UsageGauge', component: UsageGauge, args: { remaining: 3, total: 5 } } satisfies Meta<typeof UsageGauge>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 넉넉함(블루) · 20% 이하(주황) · 다 씀(빨강) · 무제한 */
export const 상태: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <UsageGauge remaining={4} total={5} />
      <UsageGauge remaining={3} total={20} />
      <UsageGauge remaining={1} total={5} />
      <UsageGauge remaining={0} total={5} />
      <UsageGauge remaining={null} />
    </div>
  ),
};

export const 기본: Story = {};
