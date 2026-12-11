import type { Meta, StoryObj } from '@storybook/react-vite';
import { UsageGauge } from './UsageGauge';

const meta = { title: '컴포넌트/UsageGauge', component: UsageGauge, args: { remaining: 720, total: 1000 } } satisfies Meta<typeof UsageGauge>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 넉넉함(블루) · 20% 아래(주황) · 거의 다 씀(남아 있으면 1%) · 다 씀(빨강) */
export const 상태: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <UsageGauge remaining={1000} total={1000} />
      <UsageGauge remaining={720} total={1000} />
      <UsageGauge remaining={150} total={1000} />
      <UsageGauge remaining={3} total={1000} />
      <UsageGauge remaining={0} total={1000} />
    </div>
  ),
};

export const 기본: Story = {};
