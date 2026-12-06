import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Info, Share2 } from 'lucide-react';
import { Button } from './ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from './ui/card';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Separator } from './ui/separator';
import { Skeleton } from './ui/skeleton';
import { Textarea } from './ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';
import { CountStepper } from './CountStepper';
import { EmptyState } from './EmptyState';
import { ProfileMenu } from './ProfileMenu';

const meta = { title: '컴포넌트/기본 부품', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** 입력칸: 한 줄은 알약형 44, 여러 줄은 모서리 16. 글자 16이라 모바일에서 확대되지 않아요. */
export const 입력칸: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-4">
      <div className="flex flex-col gap-2"><Label htmlFor="n">여행 이름</Label><Input id="n" placeholder="예: 도쿄 맛집 3박 4일" /></div>
      <div className="flex flex-col gap-2"><Label htmlFor="e">잘못 입력</Label><Input id="e" defaultValue="13/45" aria-invalid /></div>
      <div className="flex flex-col gap-2"><Label htmlFor="m">예약 번호 메모</Label><Textarea id="m" placeholder="예약 번호나 메모를 적어 두세요" /></div>
      <Input disabled placeholder="꺼짐" />
    </div>
  ),
};

/** 체크박스. 예: 예약 탭의 "예약함" 표시(P1), 약관 동의. */
export const 체크박스: Story = {
  render: () => {
    const [done, setDone] = useState(true);
    return (
      <div className="flex flex-col gap-3">
        <Label><Checkbox checked={done} onCheckedChange={(v) => setDone(v === true)} />대한항공 KE703 예약함</Label>
        <Label><Checkbox />우에노 비즈니스호텔 예약함</Label>
        <Label><Checkbox disabled />꺼짐</Label>
      </div>
    );
  },
};

/** 인원 고르기 (＋/－). */
export const 인원_고르기: Story = {
  render: () => {
    const [adult, setAdult] = useState(2);
    const [kid, setKid] = useState(1);
    return (
      <div className="flex max-w-sm flex-col">
        <CountStepper label="어른" hint="만 13세 이상" value={adult} onChange={setAdult} min={1} />
        <Separator />
        <CountStepper label="아이" hint="만 12세 이하" value={kid} onChange={setKid} />
      </div>
    );
  },
};

/** 불러오는 동안 자리 잡기. 일정 카드 모양 그대로. */
export const 로딩_뼈대: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 rounded-xl bg-card p-4 shadow-sm">
            <Skeleton className="h-5 w-2/5" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        </div>
      ))}
    </div>
  ),
};

/** 아이콘만 있는 버튼의 이름 풍선. */
export const 툴팁: Story = {
  render: () => (
    <TooltipProvider>
      <div className="flex gap-2 p-8">
        <Tooltip defaultOpen>
          <TooltipTrigger asChild><Button variant="outline" size="icon" aria-label="공유"><Share2 /></Button></TooltipTrigger>
          <TooltipContent>공유</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild><Button variant="ghost" size="icon" aria-label="예산 계산 방법"><Info /></Button></TooltipTrigger>
          <TooltipContent>1인 기준, 조회 시각 환율</TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  ),
};

/** 상단 바 오른쪽 프로필 메뉴 (카카오 닉네임·사진). 눌러서 열어 보세요. */
export const 프로필_메뉴: Story = {
  render: () => (
    <div className="flex h-72 items-start justify-end rounded-xl bg-surface p-4">
      <ProfileMenu nickname="제현" freeTripsLabel="이번 달 무료 여행 1개 남음" />
    </div>
  ),
};

/** 카드 바탕 (shadcn Card). 플래블 카드들이 이 위에 얹혀 있어요. */
export const 카드: Story = {
  render: () => (
    <Card className="max-w-sm">
      <CardHeader>
        <CardTitle>도쿄 3박 4일</CardTitle>
        <CardDescription>12월 20일–23일 · 2명</CardDescription>
      </CardHeader>
      <CardFooter><Button size="sm">열기</Button><Button size="sm" variant="outline">공유</Button></CardFooter>
    </Card>
  ),
};

/** 빈 화면. 일러스트는 아직 자리표시. */
export const 빈_화면: Story = {
  render: () => (
    <EmptyState
      illustration="emptyTrips"
      title="아직 저장한 여행이 없어요"
      description="어디로, 언제, 누구와 가는지 말해 주면 일정을 짜 드려요."
      action={<Button>새 여행 만들기</Button>}
    />
  ),
};
