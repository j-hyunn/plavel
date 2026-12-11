'use client';

import { useState, type ReactNode } from 'react';
import { CircleCheck, LoaderCircle } from 'lucide-react';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from './ui/trace';

export type ReasoningProps = {
  /** 답을 기다리는 중이면 true: "생각하는 중" + 빛이 흐르는 글자 */
  running: boolean;
  /** 걸린 시간(초). 끝난 뒤 "2초 동안 생각했어요"처럼 보입니다 */
  seconds?: number;
  /** 진행 중 제목. 기본 "생각하는 중" */
  runningLabel?: string;
  /** 끝난 뒤 제목. 기본 "생각했어요" (seconds가 있으면 "N초 동안 생각했어요") */
  doneLabel?: string;
  /** 펼쳐 볼 내용(AI가 이해한 것 등). 없으면 펼칠 수 없는 한 줄 */
  children?: ReactNode;
  className?: string;
};

/**
 * AI 답을 기다리는 동안과 그 뒤에 보이는 "생각" 한 줄 (shadcn AI Elements Reasoning 구조, Trace 위).
 * 진행 중엔 펼쳐 두고, 끝나면 접습니다. 사람이 직접 열거나 닫으면 그 선택을 따릅니다.
 */
export function Reasoning({ running, seconds, runningLabel = '생각하는 중', doneLabel, children, className }: ReasoningProps) {
  const [open, setOpen] = useState<boolean>();
  const doneTitle =
    doneLabel ?? (seconds === undefined ? '생각했어요' : seconds < 1 ? '잠깐 생각했어요' : `${formatSeconds(seconds)} 동안 생각했어요`);

  const line = (
    <TraceLine status={running ? 'running' : undefined} aria-live="polite">
      <TraceIcon className={running ? 'text-primary' : 'text-success'}>
        {running ? <LoaderCircle className="motion-safe:animate-spin" /> : <CircleCheck />}
      </TraceIcon>
      <TraceTitle>{running ? runningLabel : doneTitle}</TraceTitle>
      {running && seconds !== undefined && seconds >= 1 ? <TraceDescription>{formatSeconds(seconds)}</TraceDescription> : null}
    </TraceLine>
  );

  if (!children) return <Trace className={className}>{line}</Trace>;

  return (
    <Trace className={className}>
      <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
        <TraceCollapsibleContent>{children}</TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

function formatSeconds(s: number) {
  return `${Math.round(s)}초`;
}
