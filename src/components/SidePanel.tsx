'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn';

export type SidePanelProps = { children: ReactNode; onClose?: () => void; className?: string };

/** 데스크톱(1024px 이상) 전용. 지도 오른쪽 위로 겹쳐 열리는 장소 상세 패널. Esc로 닫힘. */
export function SidePanel({ children, onClose, className }: SidePanelProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <aside
      aria-label="장소 상세"
      className={cn('flex w-side-panel max-w-full gap-2 rounded-xl border border-line-subtle bg-surface-raised p-5 pr-3 shadow-lg', className)}
    >
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        aria-label="닫기"
        onClick={onClose}
        className="-mt-2 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
      >
        <X size={20} />
      </button>
    </aside>
  );
}
