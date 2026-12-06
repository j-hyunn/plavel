'use client';

import { useId } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button } from './ui/button';

export type CountStepperProps = {
  /** 예: 어른 */
  label: string;
  /** 예: 만 13세 이상 */
  hint?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
};

/** 인원 고르기 (＋/－). 조건 요약 바에서 인원을 누르면 대화상자 안에 어른·아이 두 줄로 씁니다. */
export function CountStepper({ label, hint, value, onChange, min = 0, max = 20 }: CountStepperProps) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="flex flex-col">
        <span id={id} className="text-body text-fg">{label}</span>
        {hint ? <span className="text-caption text-fg-tertiary">{hint}</span> : null}
      </div>
      <div role="group" aria-labelledby={id} className="flex items-center gap-3">
        <Button variant="outline" size="icon-sm" aria-label={`${label} 빼기`} disabled={value <= min} onClick={() => onChange(value - 1)}>
          <Minus />
        </Button>
        <span aria-live="polite" className="w-6 text-center text-numeric text-fg">{value}</span>
        <Button variant="outline" size="icon-sm" aria-label={`${label} 더하기`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          <Plus />
        </Button>
      </div>
    </div>
  );
}
