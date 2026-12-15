import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { TripMap, type MapPoint, type MapRoute } from './TripMap';

/**
 * 결과 화면 지도(WBS 4.2). 국내는 카카오, 해외는 구글.
 * 지도 키는 카카오·구글 콘솔에 등록한 주소(plavel.me, dev.plavel.me:3000)에서만 동작해서, Storybook(6006)에서는 보통 "불러오지 못했어요"가 보입니다.
 * 키를 시험하려면 STORYBOOK_KAKAO_JS_KEY·STORYBOOK_GOOGLE_MAPS_API_KEY를 넣고 등록한 주소에서 여세요.
 */
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const keys = { kakaoJsKey: env.STORYBOOK_KAKAO_JS_KEY ?? '', googleMapsApiKey: env.STORYBOOK_GOOGLE_MAPS_API_KEY ?? '', googleMapsMapId: env.STORYBOOK_GOOGLE_MAPS_MAP_ID ?? '' };

const SEOUL: MapPoint[] = [
  { id: 'p1', order: 1, label: '경복궁', location: { lat: 37.5796, lng: 126.977 } },
  { id: 'p2', order: 2, label: '토속촌 삼계탕', location: { lat: 37.5779, lng: 126.9714 } },
  { id: 'p3', order: 3, label: '북촌 한옥마을', location: { lat: 37.5826, lng: 126.9831 } },
  { id: 'p4', order: 4, label: '익선동', location: { lat: 37.5741, lng: 126.9897 } },
];
const TOKYO: MapPoint[] = [
  { id: 't1', order: 1, label: '센소지', location: { lat: 35.7148, lng: 139.7967 } },
  { id: 't2', order: 2, label: '우에노 공원', location: { lat: 35.7156, lng: 139.7745 } },
  { id: 't3', order: 3, label: '아키하바라', location: { lat: 35.6984, lng: 139.7731 } },
];
/** 앞 두 구간은 경로 선, 마지막은 경로를 모르는 구간(점선) */
const routesOf = (pts: MapPoint[]): MapRoute[] =>
  pts.slice(1).map((p, i) => ({ path: [pts[i].location, p.location], estimated: i === pts.length - 2 }));

const meta = {
  title: '컴포넌트/TripMap',
  component: TripMap,
  args: { provider: 'kakao', keys, points: SEOUL, routes: routesOf(SEOUL) },
  decorators: [(Story) => <div className="relative h-96 max-w-3xl overflow-hidden rounded-xl">{Story()}</div>],
} satisfies Meta<typeof TripMap>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 국내: 카카오 지도. 핀을 누르면 고른 핀이 블루로 커지고 가운데로 옵니다. */
export const 국내_카카오: Story = {
  render: (args) => {
    const [sel, setSel] = useState<string | null>(null);
    return <TripMap {...args} selectedId={sel} onSelect={setSel} />;
  },
};

/** 해외: 구글 지도 */
export const 해외_구글: Story = {
  args: { provider: 'google', points: TOKYO, routes: routesOf(TOKYO) },
  render: (args) => {
    const [sel, setSel] = useState<string | null>(null);
    return <TripMap {...args} selectedId={sel} onSelect={setSel} />;
  },
};

/** 키가 없으면 지도 자리에 안내만 */
export const 키_없음: Story = { args: { keys: { kakaoJsKey: '', googleMapsApiKey: '' } } };
