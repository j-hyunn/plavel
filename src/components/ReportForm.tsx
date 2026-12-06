'use client';

import { useId, useState } from 'react';
import { Button } from './ui/button';
import { RadioGroup, RadioGroupItem } from './ui/radio-group';
import { Textarea } from './ui/textarea';
import { cn } from '@/lib/utils';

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

/** "정보가 틀려요" 신고 내용. DialogContent 안에 넣어 씁니다. 이유 하나 고르고 보내기 = 두 번 누르면 끝. */
export function ReportForm({ place, onSubmit, onCancel }: ReportFormProps) {
  const id = useId();
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [note, setNote] = useState('');
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason) onSubmit?.(reason, note.trim());
      }}
    >
      <p id={`${id}-q`} className="text-label text-fg-secondary">
        <b className="font-semibold text-fg">{place}</b>의 어떤 정보가 틀렸나요?
      </p>
      <RadioGroup aria-labelledby={`${id}-q`} value={reason} onValueChange={(v) => setReason(v as ReportReason)}>
        {REPORT_REASONS.map((r) => (
          <label
            key={r.value}
            className={cn(
              'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 text-body text-fg transition-colors duration-150',
              reason === r.value ? 'border-primary bg-primary-soft' : 'border-line-subtle hover:bg-surface-hover',
            )}
          >
            <RadioGroupItem value={r.value} />
            {r.label}
          </label>
        ))}
      </RadioGroup>
      {reason ? (
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          aria-label="자세한 내용 (선택)"
          placeholder="알고 있는 내용을 적어 주면 더 빨리 고칠 수 있어요 (선택)"
        />
      ) : null}
      <div className="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end">
        <Button variant="outline" onClick={onCancel}>취소</Button>
        <Button type="submit" disabled={!reason}>신고하기</Button>
      </div>
    </form>
  );
}
