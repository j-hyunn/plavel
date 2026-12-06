'use client';

import { useState } from 'react';
import { ArrowUp, Link } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from './ui/input-group';
import { cn } from '@/lib/utils';

export type ChatInputProps = {
  placeholder?: string;
  onSend?: (text: string) => void;
  onAttachLink?: () => void;
  disabled?: boolean;
  className?: string;
};

/** 화면 아래 떠 있는 알약형 입력창 (shadcn InputGroup). 비어 있으면 보내기 버튼이 꺼집니다. */
export function ChatInput({ placeholder = '어디로, 언제, 누구와 떠나나요?', onSend, onAttachLink, disabled, className }: ChatInputProps) {
  const [text, setText] = useState('');
  const send = () => {
    if (!text.trim()) return;
    onSend?.(text.trim());
    setText('');
  };
  return (
    <InputGroup className={cn('h-13 shadow-md', className)}>
      <InputGroupAddon align="inline-start">
        <InputGroupButton className="size-10" aria-label="유튜브 링크 붙이기" onClick={onAttachLink} disabled={disabled}>
          <Link className="size-5" />
        </InputGroupButton>
      </InputGroupAddon>
      <InputGroupInput
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && send()}
        placeholder={placeholder}
        aria-label="메시지"
        className="px-1"
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton variant="default" className="size-10" aria-label="보내기" disabled={disabled || !text.trim()} onClick={send}>
          <ArrowUp className="size-5" strokeWidth={2.5} />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
