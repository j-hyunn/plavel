import type { Meta, StoryObj } from '@storybook/react-vite';
import { CirclePlay, Clock, MapPinned, Shuffle, Star, Wallet } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { SidePanel } from './SidePanel';
import { PlaceDetail } from './PlaceDetail';
import { PlaceChoice } from './PlaceChoice';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Skeleton } from './ui/skeleton';

const facts = [
  { icon: <Clock />, text: '09:00~17:00 · 쉬는 날: 월요일' },
  { icon: <Star />, text: '평점 4.6 (리뷰 12,480)' },
  { icon: <Wallet />, text: '입장료 무료' },
  { icon: <MapPinned />, text: '도쿄 다이토구 우에노 공원 5-20' },
  { icon: <CirclePlay />, text: <a className="text-link underline" href="#">영상에서 보기</a> },
];

const meta = {
  title: '컴포넌트/장소 상세 (BottomSheet · SidePanel)',
  component: PlaceDetail,
  args: {
    order: 3,
    name: '우에노 공원',
    meta: '공원 · 13:30–15:00',
    description: '연못 둘레를 걷고 벚꽃길을 산책해요',
    reason: '유튜버 5명이 다녀간 곳이라 점심 뒤 쉬어 가는 코스로 넣었어요',
    tip: '주말 낮엔 붐벼요. 연못 보트는 오전에 타는 게 여유로워요',
    badges: <Badge tone="primary"><CirclePlay />영상 5개</Badge>,
    facts,
    mapUrl: 'https://map.kakao.com',
    onReport: () => {},
  },
  argTypes: { badges: { control: false }, facts: { control: false }, children: { control: false } },
} satisfies Meta<typeof PlaceDetail>;
export default meta;
type Story = StoryObj<typeof meta>;

const swapButton = (
  <div className="flex flex-col gap-1 border-t border-line-subtle pt-3">
    <Button size="sm" variant="outline" className="self-start"><Shuffle />다른 곳으로 바꾸기</Button>
    <span className="text-caption text-fg-tertiary">근처의 비슷한 곳으로 바꿔요. 수정 게이지는 쓰지 않아요.</span>
  </div>
);

/** 모바일 웹(1024px 미만): 지도 아래에서 올라오는 시트 */
export const 바텀시트_모바일: Story = {
  args: { children: swapButton },
  render: (args) => (
    <div className="relative flex h-[34rem] max-w-sm flex-col justify-end overflow-hidden rounded-xl bg-surface-sunken">
      <BottomSheet><PlaceDetail {...args} /></BottomSheet>
    </div>
  ),
};

/** 데스크톱(1024px 이상): 지도 오른쪽 위로 겹쳐 열리는 패널 */
export const 사이드패널_데스크톱: Story = {
  args: { children: swapButton },
  render: (args) => (
    <div className="relative h-[40rem] max-w-3xl overflow-hidden rounded-xl bg-surface-sunken">
      <SidePanel className="absolute top-3 right-3 bottom-3 overflow-y-auto"><PlaceDetail {...args} /></SidePanel>
    </div>
  ),
};

/** "다른 곳으로 바꾸기"를 누른 뒤: 근처에서 찾는 중 */
export const 바꿀_곳_찾는_중: Story = {
  args: {
    children: (
      <div className="flex flex-col gap-2 border-t border-line-subtle pt-3">
        <span className="text-secondary text-fg-secondary">근처에서 바꿀 곳을 찾고 있어요</span>
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    ),
  },
  render: (args) => (
    <SidePanel><PlaceDetail {...args} /></SidePanel>
  ),
};

/** 검증을 통과한 곳만 최대 3곳. 누르면 그곳으로 바뀜 */
export const 바꿀_곳_고르기: Story = {
  args: {
    children: (
      <div className="flex flex-col gap-2 border-t border-line-subtle pt-3">
        <span className="text-body-strong text-fg">이곳 대신</span>
        <PlaceChoice name="아메요코 시장" time="13:30–15:00" meta="영상 7개에 나온 시장, 식사 뒤 걸어서 6분" badges={<Badge tone="primary"><CirclePlay />영상 7개</Badge>} />
        <PlaceChoice name="국립서양미술관" time="13:30–15:00" meta="평점 4.5 미술관, 식사 뒤 걸어서 9분" />
        <PlaceChoice name="시노바즈노이케" time="13:40–15:00" meta="평점 4.4 공원, 식사 뒤 걸어서 11분" />
        <Button size="sm" variant="ghost" className="self-start">그대로 두기</Button>
      </div>
    ),
  },
  render: (args) => (
    <SidePanel><PlaceDetail {...args} /></SidePanel>
  ),
};
