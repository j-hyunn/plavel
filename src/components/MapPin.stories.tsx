import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { MapPin } from './MapPin';

const meta = { title: '컴포넌트/MapPin', component: MapPin, args: { order: 1, category: '관광지', selected: false } } satisfies Meta<typeof MapPin>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 기본: Story = {};

/** 하루 보기: 코랄 종류 아이콘 핀(오른쪽 위 번호) + 동선. 핀을 눌러 선택해 보세요. 지도 배경은 예시 그림입니다. */
export const 하루_보기: Story = {
  render: () => {
    const [sel, setSel] = useState(3);
    const pts = [[15, 64], [35, 37], [57.5, 58], [82.5, 32]];
    const cats = ['관광지', '식당', '카페', '쇼핑'] as const;
    return (
      <div className="relative h-64 max-w-xl overflow-hidden rounded-xl bg-surface-sunken">
        <svg viewBox="0 0 400 188" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          <path d="M-10 140 C 80 120, 160 160, 410 90" className="fill-none stroke-line-subtle" strokeWidth={10} />
          <path d="M120 -10 L 150 200" className="fill-none stroke-line-subtle" strokeWidth={10} />
          <path d="M60 120 L 140 70 L 230 110 L 330 60" className="fill-none stroke-map-route" strokeWidth={4} strokeLinejoin="round" />
        </svg>
        {pts.map(([x, y], i) => (
          <div key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
            <MapPin order={i + 1} category={cats[i]} selected={sel === i + 1} onClick={() => setSel(i + 1)} />
          </div>
        ))}
      </div>
    );
  },
};

/** 전체 보기에서만 날짜별 색을 씁니다. */
export const 날짜별_색: Story = {
  render: () => (
    <div className="flex gap-3">
      {[1, 2, 3, 4, 5, 6, 7].map((d) => <MapPin key={d} order={d} day={d} />)}
    </div>
  ),
};

/** 종류별 아이콘. 종류가 없으면 번호만 크게 */
export const 종류: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      {(['관광지', '식당', '카페', '쇼핑', '숙소', '교통', '기타'] as const).map((c, i) => <MapPin key={c} order={i + 1} category={c} />)}
      <MapPin order={8} />
      <MapPin order={9} category="식당" selected />
    </div>
  ),
};
