'use client';

import { useRef, useState } from 'react';
import { ArrowUp, LoaderCircle } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from './ui/input-group';
import { UsageGauge, type UsageGaugeProps } from './UsageGauge';

export type ChatInputProps = {
  placeholder?: string;
  onSend?: (text: string) => void;
  /** 아래 줄 왼쪽 수정 게이지(남은 비율). 없으면 100%로 보임 */
  usage?: UsageGaugeProps;
  /** 입력을 막음(일정 만드는 중, 게이지를 다 씀 등) */
  disabled?: boolean;
  /** 답을 기다리는 중: 보내기 버튼이 도는 아이콘으로 */
  busy?: boolean;
  className?: string;
};

/** 게이지를 아직 쓰지 않을 때(처음 조건 대화 등) 보이는 값 */
const FULL_USAGE: UsageGaugeProps = { remaining: 1, total: 1 };

/**
 * 대화 입력창 (shadcn AI Elements Prompt Input 구조, InputGroup 위).
 * 여러 줄 입력칸(글이 늘면 최대 6줄까지 커짐) · 아래 줄: [사용 게이지] … [보내기]
 * Enter로 보내고 Shift+Enter로 줄을 바꿉니다(한글 조합 중 Enter는 무시). 비어 있으면 보내기가 꺼집니다.
 */
export function ChatInput({
  placeholder = '어디로, 언제, 누구와 떠나나요?',
  onSend,
  usage = FULL_USAGE,
  disabled,
  busy,
  className,
}: ChatInputProps) {
  const [text, setText] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const canSend = !disabled && !busy && text.trim().length > 0;

  const send = () => {
    if (!canSend) return;
    onSend?.(text.trim());
    setText('');
  };

  return (
    <form
      ref={formRef}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <InputGroup className="bg-surface shadow-md">
        <InputGroupTextarea
          value={text}
          disabled={disabled}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          placeholder={placeholder}
          aria-label="메시지"
          className="field-sizing-content max-h-40 min-h-12 px-4 pt-3.5 pb-1"
        />

        <InputGroupAddon align="block-end" className="gap-1">
          <UsageGauge {...usage} />
          <InputGroupButton
            type="submit"
            size="icon-sm"
            variant="default"
            className="ml-auto rounded-full"
            disabled={!canSend}
            aria-label={busy ? '답을 기다리는 중' : '보내기'}
          >
            {busy ? <LoaderCircle className="size-5 motion-safe:animate-spin" /> : <ArrowUp className="size-5" strokeWidth={2.5} />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
