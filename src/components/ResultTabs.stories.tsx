import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ResultTabs, type ResultTab } from './ResultTabs';

const meta = { title: '컴포넌트/ResultTabs', component: ResultTabs, args: { value: 'schedule', onChange: () => {} } } satisfies Meta<typeof ResultTabs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 기본: Story = {
  render: () => {
    const [tab, setTab] = useState<ResultTab>('schedule');
    return <div className="max-w-md"><ResultTabs value={tab} onChange={setTab} /></div>;
  },
};
