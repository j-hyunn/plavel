'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { X } from 'lucide-react';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

export type BottomSheetProps = { children: ReactNode; onClose?: () => void; className?: string };

/** 모바일 웹(1024px 미만) 전용. 지도에서 장소를 누르면 아래에서 올라옵니다. onClose가 있으면 닫기 버튼과 Esc로 닫힘. */
export function BottomSheet({ children, onClose, className }: BottomSheetProps) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <section
      aria-label="장소 상세"
      className={cn('rounded-t-xl border-t border-line-subtle bg-surface-raised px-5 pt-2 pb-5 shadow-lg', className)}
    >
      <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-line" />
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        {onClose ? (
          <Button variant="ghost" size="icon-sm" aria-label="닫기" onClick={onClose} className="-mt-1 -mr-2">
            <X />
          </Button>
        ) : null}
      </div>
    </section>
  );
}
