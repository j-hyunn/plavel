'use client';

import { useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, CircleDashed, ListChecks, LoaderCircle } from 'lucide-react';
import { Badge } from './ui/badge';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
  type TraceStatus,
} from './ui/trace';

/** warning: 단계는 끝났지만 일부를 확인하지 못함(예: 영업시간 2곳) · error: 단계 자체가 실패함 */
export type ChainOfThoughtStepStatus = 'running' | 'done' | 'warning' | 'error' | 'pending';

export type ChainOfThoughtStepData = {
  id: string;
  status: ChainOfThoughtStepStatus;
  /** 상태에 맞는 시제로: running "영상 속 장소 찾는 중" · done "영상 속 장소 12곳을 찾았어요" · warning "영업시간을 확인하지 못했어요" · error "예산을 계산하지 못했어요" */
  title: string;
  /** 제목 뒤 흐린 글자. 예: 3곳, 1.2초 */
  description?: string;
  /** 단계 아이콘(lucide). 없으면 상태 아이콘 */
  icon?: ReactNode;
  /** 펼쳐 볼 내용. 있으면 그 단계 줄을 눌러 열 수 있습니다 */
  detail?: ReactNode;
  /** detail을 처음부터 펼쳐 둘지(예: 날짜별 지역 뼈대처럼 바로 보여야 하는 결과) */
  detailOpen?: boolean;
};

export type ChainOfThoughtProps = {
  steps: ChainOfThoughtStepData[];
  /** 진행 중 요약 제목. 기본 "일정을 짜는 중" */
  runningTitle?: string;
  /** 끝난 뒤 요약 제목. 기본 "N단계로 일정을 짰어요" */
  doneTitle?: string;
  /** 아직 답을 기다리는 중인지. 지정하지 않으면 하는 중·대기 단계가 있는지로 정함(단계 사이 빈틈에도 진행 중으로 두려면 true) */
  running?: boolean;
  /** 처음에 펼쳐 둘지. 지정하지 않으면 진행 중엔 펼치고 끝나면 접습니다 */
  defaultOpen?: boolean;
  className?: string;
};

const STATUS: Record<ChainOfThoughtStepStatus, TraceStatus | undefined> = {
  running: 'running',
  done: undefined,
  warning: 'warning',
  error: 'error',
  pending: 'pending',
};

/**
 * AI가 거친 단계를 요약 한 줄로 보여 주고, 펼치면 단계가 한 줄씩 보이는 표시 (shadcn Chain of Thought 구조, Trace 위).
 * 요약: 진행 중 "일정을 짜는 중" → 끝나면 "4단계로 일정을 짰어요". 확인 못 한 단계가 있으면 주황, 실패한 단계가 있으면 빨강.
 * 진행 중엔 펼쳐 두고 끝나면 접습니다. 사람이 직접 열거나 닫으면 그 선택을 따릅니다.
 */
export function ChainOfThought({ steps, runningTitle = '일정을 짜는 중', doneTitle, running: runningProp, defaultOpen, className }: ChainOfThoughtProps) {
  const [open, setOpen] = useState<boolean | undefined>(defaultOpen);
  const running = runningProp ?? steps.some((s) => s.status === 'running' || s.status === 'pending');
  const failed = steps.filter((s) => s.status === 'error').length;
  const unsure = steps.filter((s) => s.status === 'warning').length;
  const finished = steps.filter((s) => s.status !== 'running' && s.status !== 'pending').length;

  const summaryStatus: TraceStatus | undefined = running ? 'running' : failed ? 'error' : unsure ? 'warning' : undefined;
  const title = running ? runningTitle : (doneTitle ?? `${steps.length}단계로 일정을 짰어요`);

  return (
    <Trace className={className}>
      <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status={summaryStatus} aria-live="polite">
            <TraceIcon className={!running && !failed && !unsure ? 'text-success' : undefined}>
              {running ? <LoaderCircle className="motion-safe:animate-spin" /> : failed || unsure ? <CircleAlert /> : <ListChecks />}
            </TraceIcon>
            <TraceTitle>{title}</TraceTitle>
            <TraceDescription>
              {running ? `${finished}/${steps.length}` : failed ? `${failed}단계는 하지 못했어요` : unsure ? `확인할 점 ${unsure}개` : null}
            </TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent keepMounted className="pl-3 text-label">
          <Trace className="gap-0.5">
            {steps.map((s) => (
              <ChainOfThoughtStep key={s.id} {...s} />
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

/** 단계 한 줄. detail이 있으면 눌러서 펼칩니다. */
export function ChainOfThoughtStep({ status, title, description, icon, detail, detailOpen }: Omit<ChainOfThoughtStepData, 'id'>) {
  const line = (
    <TraceLine status={STATUS[status]}>
      <TraceIcon className={status === 'done' ? 'text-success' : undefined}>
        {status === 'running' ? (
          <LoaderCircle className="motion-safe:animate-spin" />
        ) : status === 'error' || status === 'warning' ? (
          <CircleAlert />
        ) : status === 'pending' ? (
          <CircleDashed />
        ) : (
          (icon ?? <CircleCheck />)
        )}
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
      {description ? <TraceDescription>{description}</TraceDescription> : null}
    </TraceLine>
  );
  if (!detail) return line;
  return (
    <TraceCollapsible defaultOpen={detailOpen}>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="mt-0.5">{detail}</TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

/** 단계 안의 찾은 결과(출처·장소 이름)를 배지로. 예: 유튜브 채널, 사이트 주소 */
export function ChainOfThoughtSearchResults({ items }: { items: Array<{ key: string; label: ReactNode; href?: string }> }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((it) =>
        it.href ? (
          <Badge key={it.key} tone="neutral" asChild>
            <a href={it.href} target="_blank" rel="noreferrer" className="hover:bg-surface-hover">
              {it.label}
            </a>
          </Badge>
        ) : (
          <Badge key={it.key} tone="neutral">
            {it.label}
          </Badge>
        ),
      )}
    </div>
  );
}
