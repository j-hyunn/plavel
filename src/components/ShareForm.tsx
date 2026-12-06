'use client';

import { useState } from 'react';
import { Check, Copy, Eye } from 'lucide-react';
import { Button } from './Button';

export type ShareFormProps = {
  url: string;
  /** 복사되면 Toast를 띄우는 데 씁니다 */
  onCopied?: () => void;
};

/** 공유 창 내용. Dialog 안에 넣어 씁니다. 공유는 보기 전용이고 로그인 없이 열립니다. */
export function ShareForm({ url, onCopied }: ShareFormProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* 복사가 막힌 브라우저: 입력칸을 골라 직접 복사 */
    }
    setCopied(true);
    onCopied?.();
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 rounded-full border border-line bg-surface-sunken p-1.5 pl-4">
        <input readOnly value={url} aria-label="공유 링크" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 bg-transparent text-secondary text-fg outline-none" />
        <Button size="sm" icon={copied ? <Check /> : <Copy />} onClick={copy}>{copied ? '복사됨' : '복사'}</Button>
      </div>
      <ul className="flex flex-col gap-2 text-secondary text-fg-secondary">
        <li className="flex items-start gap-2"><Eye size={18} className="mt-0.5 shrink-0 text-fg-tertiary" />받는 사람은 로그인 없이 볼 수만 있어요.</li>
        <li className="flex items-start gap-2"><Check size={18} className="mt-0.5 shrink-0 text-fg-tertiary" />"내 여행에 담기"로 가져가 고치려면 로그인하고 여행 1개를 써요.</li>
      </ul>
    </div>
  );
}
