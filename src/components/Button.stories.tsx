import type { Meta, StoryObj } from '@storybook/react-vite';
import { ExternalLink, Share2, Trash2, X } from 'lucide-react';
import { Button } from './ui/button';

const meta = {
  title: '컴포넌트/Button',
  component: Button,
  args: { children: '일정 만들기', variant: 'default', size: 'default', disabled: false },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 주_버튼: Story = {};
export const 테두리: Story = { args: { variant: 'outline', children: <><Share2 />공유하기</> } };
export const 고스트: Story = { args: { variant: 'ghost', children: '다시 짜기' } };
export const 꺼짐: Story = { args: { disabled: true } };

/** 쓰는 곳별 크기: 큰(52)은 화면당 하나, 기본(44), 작은(36)은 카드·패널 안. */
export const 크기: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span className="text-caption text-fg-tertiary">lg · 52 — 화면당 하나뿐인 주 행동</span>
        <Button size="lg" className="max-w-sm">2,900원 결제하고 시작하기</Button>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-fg-tertiary">default · 44 — 기본: 대화상자·폼·상단 바</span>
        <div className="flex flex-wrap gap-2"><Button variant="outline">취소</Button><Button>신고하기</Button></div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-fg-tertiary">sm · 36 — 카드·패널·안내 안</span>
        <div className="flex flex-wrap gap-2"><Button size="sm"><ExternalLink />예약하기</Button><Button size="sm" variant="outline">실내로 바꾸기</Button></div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-fg-tertiary">icon 44 · icon-sm 36 — 아이콘만 (aria-label 필수)</span>
        <div className="flex flex-wrap gap-2"><Button variant="ghost" size="icon" aria-label="닫기"><X /></Button><Button variant="outline" size="icon-sm" aria-label="공유"><Share2 /></Button></div>
      </div>
    </div>
  ),
};

/** 모양: 주(블루) · 테두리 · 회색 채움 · 고스트 · 위험 · 글자 링크. 링크는 asChild로 <a>에 입힙니다. */
export const 모두: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Button>일정 만들기</Button>
      <Button variant="outline"><Share2 />공유하기</Button>
      <Button variant="secondary">나중에</Button>
      <Button variant="ghost">다시 짜기</Button>
      <Button variant="destructive"><Trash2 />여행 지우기</Button>
      <Button variant="link">약관 보기</Button>
      <Button asChild size="sm"><a href="https://www.skyscanner.co.kr" target="_blank" rel="noreferrer">스카이스캐너에서 예약하기 <ExternalLink /></a></Button>
      <Button disabled>일정 만들기</Button>
    </div>
  ),
};
