'use client';

import { useState } from 'react';
import { Check, Copy, Eye } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { toast } from './ui/sonner';

export type ShareFormProps = {
  url: string;
};

/** 공유 창 내용. DialogContent 안에 넣어 씁니다. 공유는 보기 전용이고 로그인 없이 열립니다. */
export function ShareForm({ url }: ShareFormProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('링크를 복사했어요');
    } catch {
      toast('복사가 막혀 있어요. 주소를 길게 눌러 복사해 주세요');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Input readOnly value={url} aria-label="공유 링크" onFocus={(e) => e.currentTarget.select()} className="bg-surface-sunken text-secondary" />
        <Button onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? '복사됨' : '복사'}</Button>
      </div>
      <ul className="flex flex-col gap-2 text-secondary text-fg-secondary">
        <li className="flex items-start gap-2"><Eye size={18} className="mt-0.5 shrink-0 text-fg-tertiary" />받는 사람은 로그인 없이 볼 수만 있어요.</li>
        <li className="flex items-start gap-2"><Check size={18} className="mt-0.5 shrink-0 text-fg-tertiary" />"내 여행에 담기"로 가져가 고치려면 로그인하고 여행 1개를 써요.</li>
      </ul>
    </div>
  );
}
