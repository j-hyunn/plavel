'use client';

import { useState } from 'react';
import { ArrowUp, Sparkles } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from './ui/input-group';
import { cn } from '@/lib/utils';

export type EditRequestBarProps = {
  /** 남은 수정 횟수. null이면 무제한 */
  remaining: number | null;
  /** 이 여행의 전체 수정 횟수. 예: 5 */
  total?: number;
  /** 수정 요청 보내기 */
  onSend?: (text: string) => void;
  /** 다 썼을 때 위 단계로 올리기 */
  onUpgrade?: () => void;
  className?: string;
};

/**
 * 결과 화면 아래에 늘 붙어 있는 "AI에게 수정 요청" 입력 바 (shadcn InputGroup).
 * 바로 고칠 점을 적어 보내고, 남은 수정 횟수를 항상 보여 줍니다.
 */
export function EditRequestBar({ remaining, total, onSend, onUpgrade, className }: EditRequestBarProps) {
  const [text, setText] = useState('');
  const out = remaining === 0;
  const send = () => {
    if (!text.trim()) return;
    onSend?.(text.trim());
    setText('');
  };
  const count = remaining == null ? '무제한' : `${remaining}${total ? `/${total}` : ''}회`;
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
        placeholder={out ? '수정 횟수를 다 썼어요' : '바꾸고 싶은 점을 말해 주세요'}
        aria-label="AI에게 수정 요청"
        className="px-2 disabled:bg-transparent"
      />
      <InputGroupAddon align="inline-end" className="gap-2">
        {out ? (
          <InputGroupButton variant="default" size="sm" onClick={onUpgrade}>횟수 늘리기</InputGroupButton>
        ) : (
          <>
            <InputGroupText className="text-caption whitespace-nowrap" aria-label={`남은 수정 ${count}`}>{count}</InputGroupText>
            <InputGroupButton variant="default" className="size-10" aria-label="수정 요청 보내기" disabled={!text.trim()} onClick={send}>
              <ArrowUp className="size-5" strokeWidth={2.5} />
            </InputGroupButton>
          </>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}
