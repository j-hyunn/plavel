import type { Meta, StoryObj } from '@storybook/react-vite';
import { BottomSheet } from './BottomSheet';
import { SidePanel } from './SidePanel';
import { PlaceDetail } from './PlaceDetail';

const meta = { title: '컴포넌트/장소 상세 (BottomSheet · SidePanel)', component: PlaceDetail, args: { order: 3, name: '우에노 공원', meta: '공원 · 13:30–15:00 · 무료' } } satisfies Meta<typeof PlaceDetail>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 모바일 웹(1024px 미만): 지도 아래에서 올라오는 시트 */
export const 바텀시트_모바일: Story = {
  render: (args) => (
    <div className="relative flex h-80 max-w-sm flex-col justify-end overflow-hidden rounded-xl bg-surface-sunken">
      <BottomSheet><PlaceDetail {...args} /></BottomSheet>
    </div>
  ),
};

/** 데스크톱(1024px 이상): 지도 오른쪽 위로 겹쳐 열리는 패널 */
export const 사이드패널_데스크톱: Story = {
  render: (args) => (
    <div className="relative h-96 max-w-3xl overflow-hidden rounded-xl bg-surface-sunken">
      <SidePanel className="absolute top-3 right-3 bottom-3"><PlaceDetail {...args} /></SidePanel>
    </div>
  ),
};
