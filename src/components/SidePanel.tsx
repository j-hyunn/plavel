'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { X } from 'lucide-react';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

export type SidePanelProps = { children: ReactNode; onClose?: () => void; className?: string };

/** 데스크톱(1024px 이상) 전용. 지도 오른쪽 위로 겹쳐 열리는 장소 상세 패널. 지도를 가리지 않게 모달이 아니며, Esc로 닫힘. */
export function SidePanel({ children, onClose, className }: SidePanelProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <aside
      aria-label="장소 상세"
      className={cn('flex w-side-panel max-w-full gap-2 rounded-xl border border-line-subtle bg-card p-5 pr-3 shadow-lg', className)}
    >
      <div className="min-w-0 flex-1">{children}</div>
      <Button variant="ghost" size="icon-sm" aria-label="닫기" onClick={onClose} className="-mt-2">
        <X />
      </Button>
    </aside>
  );
}
