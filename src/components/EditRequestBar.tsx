'use client';

import { useState } from 'react';
import { ArrowUp, Sparkles } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from './ui/input-group';
import { UsageGauge, type UsageGaugeProps } from './UsageGauge';
import { cn } from '@/lib/utils';

export type EditRequestBarProps = {
  /** 남은 수정 게이지(화면엔 %만). 없으면 100% */
  usage?: UsageGaugeProps;
  /** 수정 요청 보내기 */
  onSend?: (text: string) => void;
  /** 게이지를 다 썼을 때 위 단계로 올리기 */
  onUpgrade?: () => void;
  /** 답을 기다리는 중 등으로 보내기를 막음 */
  disabled?: boolean;
  className?: string;
};

const FULL_USAGE: UsageGaugeProps = { remaining: 1, total: 1 };

/**
 * 모바일 결과 화면 아래에 늘 붙어 있는 "AI에게 수정 요청" 입력 바 (shadcn InputGroup).
 * 바로 고칠 점을 적어 보내고, 남은 수정 게이지를 항상 보여 줍니다.
 */
export function EditRequestBar({ usage = FULL_USAGE, onSend, onUpgrade, disabled, className }: EditRequestBarProps) {
  const [text, setText] = useState('');
  const out = usage.remaining <= 0;
  const canSend = !out && !disabled && text.trim().length > 0;
  const send = () => {
    if (!canSend) return;
    onSend?.(text.trim());
    setText('');
  };
  return (
    <InputGroup className={cn('h-13 border-line-subtle bg-card shadow-lg', className)}>
      <InputGroupAddon align="inline-start" className="pl-4">
        <Sparkles className="size-5 text-accent" />
      </InputGroupAddon>
      <InputGroupInput
        value={text}
        disabled={out}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && send()}
        placeholder={out ? '수정 게이지를 다 썼어요' : '바꿀 점을 말해 주세요'}
        aria-label="AI에게 수정 요청"
        className="px-2 disabled:bg-transparent"
      />
      <InputGroupAddon align="inline-end" className="gap-1">
        {out ? (
          <InputGroupButton variant="default" size="sm" onClick={onUpgrade}>게이지 늘리기</InputGroupButton>
        ) : (
          <>
            <UsageGauge {...usage} />
            <InputGroupButton variant="default" className="size-10" aria-label="수정 요청 보내기" disabled={!canSend} onClick={send}>
              <ArrowUp className="size-5" strokeWidth={2.5} />
            </InputGroupButton>
          </>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}
