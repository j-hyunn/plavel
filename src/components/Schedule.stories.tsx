import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { CirclePlay, Star } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { DayTabs } from './DayTabs';
import { Notice } from './Notice';
import { PlaceCard } from './PlaceCard';
import { TourSlot } from './TourSlot';
import { TransitLeg } from './TransitLeg';
import { WeatherIcon } from './WeatherIcon';

const meta = { title: '컴포넌트/일정', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const DAYS = [
  { id: 'd1', label: '1일차', date: '12/20 (토)', city: '도쿄' },
  { id: 'd2', label: '2일차', date: '12/21 (일)', city: '도쿄' },
  { id: 'd3', label: '3일차', date: '12/22 (월)', city: '하코네' },
  { id: 'd4', label: '4일차', date: '12/23 (화)', city: '도쿄' },
];

/** 하루씩 보기. 여러 도시 일주면 도시 이름이 붙고, '전체'를 고르면 지도가 날짜별 색으로 바뀝니다. */
export const 날짜_탭: Story = {
  render: () => {
    const [d, setD] = useState('d1');
    return <DayTabs days={DAYS} value={d} onChange={setD} showAll className="max-w-xl" />;
  },
};

/** 예보 범위(국내 10일·해외 5일) 안의 날은 날짜 탭 이름 옆에 날씨 아이콘이 붙습니다. */
export const 날짜_탭_날씨: Story = {
  render: () => {
    const [d, setD] = useState('d1');
    const icons = [
      <WeatherIcon key="1" condition="clear" label="맑음" />,
      <WeatherIcon key="2" condition="rain" label="비" />,
      <WeatherIcon key="3" condition="partly_cloudy" label="구름많음" />,
      undefined,
    ];
    return <DayTabs days={DAYS.map((x, i) => ({ ...x, icon: icons[i] }))} value={d} onChange={setD} className="max-w-xl" />;
  },
};

/** 카드 사이 이동 구간과, 여러 도시 일주의 도시 간 이동 블록. */
export const 이동_구간: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-2">
      <TransitLeg mode="walk" label="도보 8분" />
      <TransitLeg mode="subway" label="야마노테선 12분" cost="₩ 1,800" />
      <TransitLeg mode="bus" label="버스 45분" warning="환승 3번" />
      <TransitLeg mode="train" label="로망스카" cost="₩ 21,000" cityMove={{ from: '도쿄 신주쿠', to: '하코네유모토', time: '1시간 25분' }} className="mt-2" />
    </div>
  ),
};

/** 일정 안의 투어 자리. 실제 상품이 아니라 제안이라 점선, 예약 사이트 검색으로 연결합니다. */
export const 투어_자리: Story = {
  render: () => (
    <TourSlot
      className="max-w-xl"
      title="하코네 일일 버스투어"
      time="3일차 08:00–18:00"
      reason="대중교통으로 가면 환승이 3번이라, 이날은 투어가 편해요."
      links={[{ site: '클룩', href: 'https://www.klook.com/ko/search/result/?query=하코네' }, { site: '마이리얼트립', href: 'https://www.myrealtrip.com/search?q=하코네' }]}
    />
  ),
};

/** 일정 위 안내: 비 오는 날 실내 대안, 취향이 반영된 이유, 일반 안내. */
export const 안내: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-3">
      <Notice kind="weather" title="2일차 오후에 비 소식이 있어요 (강수 70%)" action={<Button size="sm" variant="outline">실내로 바꾸기</Button>}>
        우에노 공원 대신 도쿄 국립박물관을 넣을 수 있어요.
      </Notice>
      <Notice kind="taste" title="지난 여행에서 고른 취향을 반영했어요">
        박물관을 두 번 빼셔서 줄이고, 시장·골목 식당을 늘렸어요.
      </Notice>
      <Notice>영업시간은 방문 전에 한 번 더 확인해 주세요.</Notice>
    </div>
  ),
};

/** 하루 일정을 모아 본 모습. */
export const 하루_일정: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-4">
      <DayTabs days={DAYS} value="d1" onChange={() => {}} />
      <Notice kind="taste" title="취향 반영">맛집 위주로, 걷기는 보통으로 짰어요.</Notice>
      <div>
        <PlaceCard order={1} name="센소지" time="09:30–10:30" meta="사원 · 아사쿠사" badges={<><Badge tone="accent"><Star fill="currentColor" />추천</Badge><Badge tone="primary"><CirclePlay />영상 3개</Badge></>} moveToNext={<TransitLeg mode="walk" label="도보 8분" className="py-0" />} />
        <PlaceCard order={2} name="텐동 마사루" time="11:00–12:00" meta="식당 · 1인 2,500엔" moveToNext={<TransitLeg mode="subway" label="긴자선 6분" cost="₩ 1,600" className="py-0" />} />
        <PlaceCard order={3} name="우에노 공원" time="13:30–15:00" meta="공원 · 무료" />
      </div>
    </div>
  ),
};
