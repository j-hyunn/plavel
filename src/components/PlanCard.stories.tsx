import type { Meta, StoryObj } from '@storybook/react-vite';
import { PlanCard } from './PlanCard';

const meta = {
  title: '컴포넌트/일정 카드 (PlanCard)',
  component: PlanCard,
  args: { title: '도쿄 여행 일정', dates: '12/19(토)–12/22(화) · 3박 4일', meta: '장소 14곳 · 1인 약 82만 원(추정)' },
  decorators: [(Story) => <div className="flex max-w-md flex-col gap-3"><p>첫날은 아사쿠사에서 시작해 우에노로 넘어가는 동선을 짰어요.</p><Story /></div>],
} satisfies Meta<typeof PlanCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 일정이 나오면 대화에 붙는 카드(아이콘 칸·그림자 없이 글자 두 줄 + 화살표). 누르면 결과 화면이 열림 */
export const 기본: Story = {};

/** 대화로 고친 뒤: 바뀐 날을 제목 옆에 파랑 작은 글자로 */
export const 수정됨: Story = { args: { badge: '2일차 바뀜' } };

/** 고치기 전 버전: 최신 일정만 열려서 흐리게, 화살표 없이 제목 옆에 "지난 일정" */
export const 지난_일정: Story = { args: { stale: true } };
