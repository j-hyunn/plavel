'use client';

import { useState } from 'react';
import { ArrowUp, Link } from 'lucide-react';
import { cn } from './cn';

export type ChatInputProps = {
  placeholder?: string;
  onSend?: (text: string) => void;
  onAttachLink?: () => void;
};

/** 화면 아래 떠 있는 알약형 입력창. 비어 있으면 보내기 버튼이 꺼집니다. */
export function ChatInput({ placeholder = '어디로, 언제, 누구와 떠나나요?', onSend, onAttachLink }: ChatInputProps) {
  const [text, setText] = useState('');
  const send = () => {
    if (!text.trim()) return;
    onSend?.(text.trim());
    setText('');
  };
  const iconBtn = 'inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-focus';
  return (
    <div className="flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pr-1.5 pl-2 shadow-md focus-within:border-focus">
      <button type="button" aria-label="유튜브 링크 붙이기" onClick={onAttachLink} className={cn(iconBtn, 'text-fg-secondary hover:bg-surface-hover')}>
        <Link size={20} />
      </button>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && send()}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-fg-placeholder"
      />
      <button
        type="button"
        aria-label="보내기"
        disabled={!text.trim()}
        onClick={send}
        className={cn(iconBtn, 'bg-primary text-on-primary hover:bg-primary-hover active:scale-95 disabled:cursor-default disabled:bg-surface-sunken disabled:text-fg-disabled')}
      >
        <ArrowUp size={20} strokeWidth={2.5} />
      </button>
    </div>
  );
}
