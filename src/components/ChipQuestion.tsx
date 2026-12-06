'use client';

import type { ReactElement } from 'react';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group';

export type ChipOption = { value: string; label: string; icon?: ReactElement };

export type ChipQuestionProps = {
  /** AI가 되묻는 말. 예: 항공권은 이미 있나요? */
  question: string;
  options: ChipOption[];
  /** 고른 값들. 하나만 고르는 질문이면 길이 0~1 */
  value: string[];
  onChange: (value: string[]) => void;
  /** 여러 개 고르기 (관심사 등) */
  multiple?: boolean;
  /** 몇 번째 질문인지. 예: 1/3 (질문은 최대 3번) */
  step?: string;
};

/** 빠진 조건만 칩으로 되묻는 블록. AI 답 자리(말풍선 없이)에 들어갑니다. 화살표 키로 칩 사이를 옮겨 다닐 수 있어요. */
export function ChipQuestion({ question, options, value, onChange, multiple = false, step }: ChipQuestionProps) {
  const items = options.map((o) => (
    <ToggleGroupItem key={o.value} value={o.value} aria-label={o.label}>
      {o.icon}
      {o.label}
    </ToggleGroupItem>
  ));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body text-chat-ai-fg">
        {question}
        {step ? <span className="ml-2 text-caption text-fg-tertiary">{step}</span> : null}
      </p>
      {multiple ? (
        <ToggleGroup type="multiple" aria-label={question} value={value} onValueChange={onChange}>{items}</ToggleGroup>
      ) : (
        <ToggleGroup type="single" aria-label={question} value={value[0] ?? ''} onValueChange={(v) => onChange(v ? [v] : [])}>{items}</ToggleGroup>
      )}
      {multiple ? <span className="text-caption text-fg-tertiary">여러 개 골라도 돼요</span> : null}
    </div>
  );
}
