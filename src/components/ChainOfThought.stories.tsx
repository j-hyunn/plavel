import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Clock, MapPinned, Route, Wallet } from 'lucide-react';
import { ChainOfThought, ChainOfThoughtSearchResults, type ChainOfThoughtStepData } from './ChainOfThought';
import { AiMessage, UserMessage } from './ChatMessage';
import { Button } from './ui/button';

const meta = {
  title: '컴포넌트/대화/ChainOfThought',
  component: ChainOfThought,
  args: { steps: [] },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof ChainOfThought>;
export default meta;
type Story = StoryObj<typeof meta>;

const DONE: ChainOfThoughtStepData[] = [
  {
    id: 'videos',
    status: 'done',
    icon: <MapPinned />,
    title: '영상 속 장소 12곳을 찾았어요',
    description: '영상 4개',
    detail: (
      <ChainOfThoughtSearchResults
        items={[
          { key: 'a', label: '먹방 여행 채널' },
          { key: 'b', label: '도쿄 로컬 가이드' },
          { key: 'c', label: '텐동 마사루' },
          { key: 'd', label: '츠키지 장외시장' },
        ]}
      />
    ),
  },
  { id: 'hours', status: 'done', icon: <Clock />, title: '영업시간을 확인했어요', description: '휴무 2곳 뺌' },
  { id: 'route', status: 'done', icon: <Route />, title: '날짜별 동선을 짰어요', description: '하루 평균 이동 38분' },
  { id: 'budget', status: 'done', icon: <Wallet />, title: '예산에 맞췄어요', description: '1인 68만 원' },
];

/** 일정 생성 흐름: 단계가 하나씩 끝나고, 다 끝나면 "4단계로 일정을 짰어요"로 접힙니다. */
export const 일정_짜는_흐름: Story = {
  render: () => {
    const [done, setDone] = useState(0);
    useEffect(() => {
      if (done >= DONE.length) return;
      const id = setTimeout(() => setDone((d) => d + 1), 1200);
      return () => clearTimeout(id);
    }, [done]);
    const runningTitles = ['영상 속 장소 찾는 중', '영업시간 확인하는 중', '날짜별 동선 짜는 중', '예산 맞추는 중'];
    const steps: ChainOfThoughtStepData[] = DONE.map((s, i) =>
      i < done ? s : i === done ? { id: s.id, status: 'running', icon: s.icon, title: runningTitles[i] } : { id: s.id, status: 'pending', title: runningTitles[i].replace(' 중', '') },
    );
    return (
      <div className="flex max-w-content flex-col gap-5">
        <UserMessage>이 조건으로 짜 줘</UserMessage>
        <AiMessage>
          <ChainOfThought steps={steps} />
          {done >= DONE.length ? <p>도쿄 3박 4일 일정을 짰어요. 첫날은 아사쿠사에서 시작해요.</p> : null}
        </AiMessage>
        <Button variant="outline" size="sm" className="self-start" onClick={() => setDone(0)}>다시 보기</Button>
      </div>
    );
  },
};

/** 끝남(펼쳐 둔 상태). 첫 단계는 눌러서 찾은 출처를 볼 수 있습니다. */
export const 끝남: Story = { args: { steps: DONE, defaultOpen: true } };

/** 한 단계에서 일부를 확인하지 못하면 요약이 주황 + "확인할 점 1개" */
export const 실패_포함: Story = {
  args: {
    defaultOpen: true,
    steps: [
      DONE[0],
      { id: 'hours', status: 'warning', icon: <Clock />, title: '영업시간을 확인하지 못했어요', description: '2곳' },
      DONE[2],
      DONE[3],
    ],
  },
};
