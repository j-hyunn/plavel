import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { CalendarDays, MapPin, TrainFront, Users, Wallet } from 'lucide-react';
import { Confirmation, type ConfirmationItem } from './Confirmation';
import { AiMessage } from './ChatMessage';
import { Button } from './ui/button';

const meta = { title: '컴포넌트/대화/Confirmation', component: Confirmation, args: { title: '' }, parameters: { layout: 'padded' } } satisfies Meta<typeof Confirmation>;
export default meta;
type Story = StoryObj<typeof meta>;

const ITEMS: ConfirmationItem[] = [
  { icon: <MapPin />, label: '여행지', value: '전주' },
  { icon: <CalendarDays />, label: '날짜', value: '1/22(금)–1/24(일) · 2박 3일' },
  { icon: <Users />, label: '인원', value: '3명' },
  { icon: <Wallet />, label: '예산', value: '예산 보통', isDefault: true },
  { icon: <TrainFront />, label: '이동', value: 'KTX', isDefault: true },
];

/** 조건이 다 모였을 때 AI 답 아래에 붙는 확인 카드. 누르면 한 줄 기록으로 접힙니다. */
export const 조건_확인: Story = {
  render: () => {
    const [state, setState] = useState<'pending' | 'accepted' | 'rejected'>('pending');
    return (
      <div className="flex max-w-content flex-col gap-4">
        <AiMessage>
          <p>좋아요. 전주 2박 3일, 3명으로 정리했어요.</p>
          <Confirmation
            state={state}
            title="이 조건으로 일정을 짤까요?"
            description="바꾸고 싶은 게 있으면 아래 입력창에 적어 주세요."
            items={ITEMS}
            confirmLabel="이 조건으로 짜기"
            acceptedText="이 조건으로 일정을 짜요"
            onConfirm={() => setState('accepted')}
          />
        </AiMessage>
        {state !== 'pending' ? (
          <Button variant="ghost" size="sm" className="self-start" onClick={() => setState('pending')}>
            다시 보기
          </Button>
        ) : null}
      </div>
    );
  },
};

/** 목록 없이 제목·설명만 */
export const 간단: Story = {
  render: () => (
    <div className="max-w-content">
      <Confirmation title="수정 요청을 1번 쓸까요?" description="남은 수정 요청 3번 중 1번이 차감돼요." confirmLabel="수정하기" denyLabel="취소" onDeny={() => {}} />
    </div>
  ),
};

/** 답한 뒤 접힌 모습 */
export const 답한_뒤: Story = {
  render: () => (
    <div className="flex max-w-content flex-col gap-3">
      <Confirmation state="accepted" title="" acceptedText="이 조건으로 일정을 짜요" />
      <Confirmation state="rejected" title="" rejectedText="조건을 바꾸기로 했어요" />
    </div>
  ),
};
