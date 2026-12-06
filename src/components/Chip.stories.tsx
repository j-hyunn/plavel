import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Plane } from 'lucide-react';
import { Chip } from './Chip';

const meta = {
  title: '컴포넌트/Chip',
  component: Chip,
  args: { children: '항공권 있음', selected: true },
  argTypes: { icon: { control: false } },
} satisfies Meta<typeof Chip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 기본: Story = { args: { icon: <Plane /> } };
export const 조건_고르기: Story = {
  render: () => {
    const [flight, setFlight] = useState<'yes' | 'no'>('yes');
    const [tags, setTags] = useState<string[]>(['아이 동반']);
    const toggle = (t: string) => setTags((v) => (v.includes(t) ? v.filter((x) => x !== t) : [...v, t]));
    return (
      <div className="flex flex-col gap-3">
        <div className="flex gap-2">
          <Chip icon={<Plane />} selected={flight === 'yes'} onSelectedChange={() => setFlight('yes')}>항공권 있음</Chip>
          <Chip selected={flight === 'no'} onSelectedChange={() => setFlight('no')}>아직 없어요</Chip>
        </div>
        <div className="flex flex-wrap gap-2">
          {['혼자', '친구', '아이 동반', '저예산', '맛집 위주'].map((t) => (
            <Chip key={t} selected={tags.includes(t)} onSelectedChange={() => toggle(t)}>{t}</Chip>
          ))}
        </div>
      </div>
    );
  },
};
