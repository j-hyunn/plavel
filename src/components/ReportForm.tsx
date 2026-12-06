'use client';

import { useState } from 'react';
import { cn } from './cn';
import { Button } from './Button';

export const REPORT_REASONS = [
  { value: 'closed', label: '문을 닫았어요 (폐업·이전)' },
  { value: 'hours', label: '영업시간이 달라요' },
  { value: 'price', label: '가격이 달라요' },
  { value: 'location', label: '위치가 달라요' },
  { value: 'other', label: '다른 문제예요' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['value'];

export type ReportFormProps = {
  /** 신고할 장소 이름 */
  place: string;
  onSubmit?: (reason: ReportReason, note: string) => void;
  onCancel?: () => void;
};

/** "정보가 틀려요" 신고 내용. Dialog 안에 넣어 씁니다. 이유 하나 고르고 보내기 = 두 번 누르면 끝. */
export function ReportForm({ place, onSubmit, onCancel }: ReportFormProps) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason) onSubmit?.(reason, note.trim());
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-label text-fg-secondary"><b className="font-semibold text-fg">{place}</b>의 어떤 정보가 틀렸나요?</legend>
        {REPORT_REASONS.map((r) => {
          const on = reason === r.value;
          return (
            <label
              key={r.value}
              className={cn(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 text-body transition-colors duration-150',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus',
                on ? 'border-primary bg-primary-soft text-fg' : 'border-line-subtle text-fg hover:bg-surface-hover',
              )}
            >
              <input type="radio" name="reason" value={r.value} checked={on} onChange={() => setReason(r.value)} className="sr-only" />
              <span className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-primary' : 'border-line')}>
                {on ? <span className="size-2.5 rounded-full bg-primary" /> : null}
              </span>
              {r.label}
            </label>
          );
        })}
      </fieldset>
      {reason ? (
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="알고 있는 내용을 적어 주면 더 빨리 고칠 수 있어요 (선택)"
          className="resize-none rounded-lg border border-line bg-surface p-3 text-body text-fg outline-none placeholder:text-fg-placeholder focus:border-focus"
        />
      ) : null}
      <div className="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end">
        <Button variant="secondary" onClick={onCancel}>취소</Button>
        <Button type="submit" disabled={!reason}>신고하기</Button>
      </div>
    </form>
  );
}
