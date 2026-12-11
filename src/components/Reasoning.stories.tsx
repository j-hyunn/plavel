import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Reasoning } from './Reasoning';
import { AiMessage, UserMessage } from './ChatMessage';
import { Button } from './ui/button';

const meta = { title: '컴포넌트/대화/Reasoning', component: Reasoning, args: { running: false }, parameters: { layout: 'padded' } } satisfies Meta<typeof Reasoning>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 답을 기다리는 동안: 빛이 흐르는 글자 + 걸린 초. 답이 오면 "N초 동안 생각했어요"로 접히고, 눌러서 이해한 조건을 봅니다. */
export const 대화_흐름: Story = {
  render: () => {
    const [running, setRunning] = useState(true);
    const [sec, setSec] = useState(0);
    useEffect(() => {
      if (!running) return;
      setSec(0);
      const id = setInterval(() => setSec((s) => s + 1), 1000);
      const done = setTimeout(() => setRunning(false), 3200);
      return () => { clearInterval(id); clearTimeout(done); };
    }, [running]);
    return (
      <div className="flex max-w-content flex-col gap-5">
        <UserMessage>2월에 친구 셋이랑 도쿄 2박 3일, 1인 70만 원</UserMessage>
        <AiMessage>
          {running ? (
            <Reasoning running seconds={sec} runningLabel="말씀을 정리하는 중" />
          ) : (
            <>
              <Reasoning running={false} seconds={3.2}>
                <ul className="flex flex-col gap-1">
                  <li>여행지: 도쿄</li>
                  <li>날짜: 2박 3일</li>
                  <li>인원: 4명</li>
                  <li>예산: 1인 70만 원</li>
                </ul>
              </Reasoning>
              <p>좋아요. 2월 도쿄 2박 3일, 4명이서 1인 70만 원으로 정리했어요. 출발 날짜를 알려 주세요.</p>
            </>
          )}
        </AiMessage>
        <Button variant="outline" size="sm" className="self-start" onClick={() => setRunning(true)}>다시 보기</Button>
      </div>
    );
  },
};

export const 생각하는_중: Story = { args: { running: true, seconds: 2, runningLabel: '말씀을 정리하는 중' } };
export const 끝남_펼칠_내용_없음: Story = { args: { running: false, seconds: 0.6 } };
