import type { Meta, StoryObj } from '@storybook/react-vite';
import { AiMessage, UserMessage } from './ChatMessage';
import { DaySkeleton, type DaySkeletonDay } from './DaySkeleton';
import { Reasoning } from './Reasoning';

const meta = { title: '컴포넌트/대화/날짜별 뼈대', component: DaySkeleton, parameters: { layout: 'padded' } } satisfies Meta<typeof DaySkeleton>;
export default meta;
type Story = StoryObj<typeof meta>;

const osaka: DaySkeletonDay[] = [
  { day: 1, date: '2027-03-04', weekday: '목', kind: 'half', areas: ['난바', '도톤보리'] },
  { day: 2, date: '2027-03-05', weekday: '금', kind: 'full', areas: ['기요미즈데라', '기온'] },
  { day: 3, date: '2027-03-06', weekday: '토', kind: 'full', areas: ['오사카성', '우메다', '신세카이'] },
  { day: 4, date: '2027-03-07', weekday: '일', kind: 'half', areas: ['신사이바시'] },
];

const danang: DaySkeletonDay[] = [
  { day: 1, date: '2027-02-24', weekday: '수', kind: 'travel', areas: [] },
  { day: 2, date: '2027-02-25', weekday: '목', kind: 'full', areas: ['미케비치', '손짜반도'] },
  { day: 3, date: '2027-02-26', weekday: '금', kind: 'full', areas: ['바나힐'] },
  { day: 4, date: '2027-02-27', weekday: '토', kind: 'full', areas: ['호이안 올드타운'] },
  { day: 5, date: '2027-02-28', weekday: '일', kind: 'travel', areas: [] },
];

/** 목록만. 날마다 한 줄, 지역 이름만 */
export const 오사카: Story = { args: { days: osaka } };

/** 대화 화면에선 아직 안 씀(짜는 동안엔 개수만 보여 줌). 일정 결과(3.4)에서 날짜별 요약으로 쓸 수 있게 둔 모양. 밤 비행기 날은 흐리게. */
export const 대화_안: Story = {
  args: { days: danang },
  render: (args) => (
    <div className="flex max-w-content flex-col gap-5">
      <UserMessage>2월 말에 다낭 3박 5일, 바나힐이랑 호이안은 꼭</UserMessage>
      <AiMessage>
        <Reasoning running={false} seconds={6.2}>
          <div className="flex flex-col gap-1">
            <p>다낭 · 2/24(수)–2/28(일) · 3박 5일 · 2명</p>
            <p>말씀 안 하신 건 기본값으로: 예산 보통 · 숙소 호텔</p>
          </div>
        </Reasoning>
        <p>바나힐과 호이안은 하루씩 따로 잡고, 도착 다음 날은 해변 위주로 가볍게 묶었어요.</p>
        <DaySkeleton days={args.days} />
      </AiMessage>
    </div>
  ),
};
