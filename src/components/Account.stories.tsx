import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from './Button';
import { KakaoLoginButton } from './KakaoLoginButton';
import { Notice } from './Notice';
import { PriceOption } from './PriceOption';
import { TripCard } from './TripCard';

const meta = { title: '컴포넌트/로그인·결제·내 여행', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** 카카오 로그인만 둡니다. 색은 카카오 가이드 그대로(라이트·다크 같음). */
export const 카카오_로그인: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-3">
      <KakaoLoginButton />
      <KakaoLoginButton width="compact" />
      <p className="text-caption text-fg-tertiary">계획을 만들려면 로그인이 필요해요. 공유받은 계획은 로그인 없이 볼 수 있어요.</p>
    </div>
  ),
};

/** 이번 달 무료 여행을 다 쓴 뒤 고르는 여행 이용권 셋. 결제 전 환불 불가 안내. */
export const 이용권_고르기: Story = {
  render: () => {
    const [v, setV] = useState('20');
    return (
      <div role="radiogroup" aria-label="여행 이용권" className="flex max-w-3xl flex-col gap-4">
        <p className="text-secondary text-fg-secondary">이번 달 무료 여행 <b className="font-semibold text-fg">0개</b> 남음 · 여행 1개 = 날짜 범위 하나, 도시 수 상관없음</p>
        <div className="grid gap-3 md:grid-cols-3">
          <PriceOption name="수정 5회" price="1,900원" description="큰 틀만 정하고 조금 고칠 때" selected={v === '5'} onSelect={() => setV('5')} />
          <PriceOption name="수정 20회" price="2,900원" description="하루하루 꼼꼼히 다듬을 때" recommended selected={v === '20'} onSelect={() => setV('20')} />
          <PriceOption name="무제한" price="4,900원" description="출발 전까지 계속 바꿀 때" selected={v === 'inf'} onSelect={() => setV('inf')} />
        </div>
        <Notice kind="warning" title="생성을 시작하면 환불할 수 없어요">결제 후 바로 계획을 만들기 시작해요.</Notice>
        <Button size="lg" className="self-stretch md:self-end">2,900원 결제하고 시작하기</Button>
      </div>
    );
  },
};

/** 수정 횟수를 다 써서 위 단계로 올릴 때는 차액만. */
export const 차액_업그레이드: Story = {
  render: () => (
    <div className="grid max-w-3xl gap-3 md:grid-cols-3">
      <PriceOption name="수정 5회" price="1,900원" description="지금 쓰는 이용권" selected={false} onSelect={() => {}} disabled />
      <PriceOption name="수정 20회" price="2,900원" difference="+1,000원" selected onSelect={() => {}} />
      <PriceOption name="무제한" price="4,900원" difference="+3,000원" selected={false} onSelect={() => {}} />
    </div>
  ),
};

/** 홈·내 여행 목록. 예약 진행 상태를 막대로. */
export const 여행_카드: Story = {
  render: () => (
    <div className="grid max-w-3xl gap-3 md:grid-cols-2">
      <TripCard title="도쿄 · 하코네" dates="12월 20일–23일 · 3박 4일" meta="3명 · 맛집 위주" booked={{ done: 1, total: 3 }} shared />
      <TripCard title="제주" dates="1월 10일–12일 · 2박 3일" meta="가족 3명 · 아이 동반" booked={{ done: 3, total: 3 }} />
      <TripCard title="부산" dates="9월 5일–6일 · 1박 2일" meta="혼자" past />
    </div>
  ),
};
