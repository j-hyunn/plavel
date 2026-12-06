import type { Meta, StoryObj } from '@storybook/react-vite';
import { TripScreen } from './TripScreen';

const meta = {
  title: '화면/여행 결과',
  component: TripScreen,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof TripScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 데스크톱: 왼쪽 대화 패널 420 + 오른쪽 결과. 지도 핀을 누르면 오른쪽 사이드 패널. */
export const 데스크톱: Story = { globals: { viewport: { value: 'desktop' } } };

/** 모바일 웹: 대화/결과를 위에서 바꾸고, 지도 핀을 누르면 바텀시트. */
export const 모바일_웹: Story = { globals: { viewport: { value: 'mobile' } } };
