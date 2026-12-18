'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Eye, Link2Off, Send } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Skeleton } from './ui/skeleton';
import { toast } from './ui/sonner';

export type ShareFormProps = {
  /** 공유 주소. 만드는 중이면 null */
  url: string | null;
  /** 휴대폰 공유 창(카톡 등)에 같이 넘길 제목. 예: "도쿄 3박 4일 여행" */
  title?: string;
  /** 있으면 "공유 그만하기" 버튼(누르면 그 주소가 더는 열리지 않음) */
  onStop?: () => void;
  /** 공유를 끄는 중 */
  stopping?: boolean;
};

/**
 * 공유 창 내용(WBS 5.2). DialogContent 안에 넣어 씁니다. 공유는 보기 전용이고 로그인 없이 열립니다.
 * 휴대폰처럼 기기 공유 창이 있으면 "보내기"로 카톡 등에 바로 보내고, 없으면 복사만.
 */
export function ShareForm({ url, title, onStop, stopping }: ShareFormProps) {
  const [copied, setCopied] = useState(false);
  // 기기 공유 창(navigator.share)은 그린 뒤에 확인(서버 그림과 어긋나지 않게)
  const [canSend, setCanSend] = useState(false);
  useEffect(() => setCanSend(typeof navigator !== 'undefined' && typeof navigator.share === 'function'), []);

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('링크를 복사했어요');
    } catch {
      toast('복사가 막혀 있어요. 주소를 길게 눌러 복사해 주세요');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const send = async () => {
    if (!url) return;
    try {
      await navigator.share({ title, url });
    } catch {
      // 사용자가 닫음
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        {url ? (
          <Input readOnly value={url} aria-label="공유 링크" onFocus={(e) => e.currentTarget.select()} className="bg-surface-sunken text-secondary" />
        ) : (
          <Skeleton className="h-11 flex-1" aria-label="공유 링크를 만드는 중" />
        )}
        <Button onClick={copy} disabled={!url} variant={canSend ? 'outline' : 'default'}>
          {copied ? <Check /> : <Copy />}
          {copied ? '복사됨' : '복사'}
        </Button>
      </div>
      {canSend ? (
        <Button size="lg" onClick={send} disabled={!url}>
          <Send />
          카톡 등으로 보내기
        </Button>
      ) : null}
      <ul className="flex flex-col gap-2 text-secondary text-fg-secondary">
        <li className="flex items-start gap-2"><Eye size={18} className="mt-0.5 shrink-0 text-fg-tertiary" />받는 사람은 로그인 없이 일정·예산·예약 탭을 볼 수만 있어요. 대화는 보이지 않아요.</li>
        <li className="flex items-start gap-2"><Check size={18} className="mt-0.5 shrink-0 text-fg-tertiary" />일정을 고치면 같은 링크에 바로 반영돼요.</li>
      </ul>
      {onStop && url ? (
        <Button variant="ghost" size="sm" className="self-start text-fg-secondary" onClick={onStop} disabled={stopping}>
          <Link2Off />
          공유 그만하기
        </Button>
      ) : null}
    </div>
  );
}
