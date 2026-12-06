'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { CircleCheck } from 'lucide-react';
import { cn } from './cn';

export type ToastProps = {
  open: boolean;
  children: ReactNode;
  onClose?: () => void;
  /** 자동으로 사라지기까지(ms). 0이면 그대로 */
  duration?: number;
  icon?: ReactNode;
  className?: string;
};

/** 화면 아래 잠깐 뜨는 알림. 예: 링크를 복사했어요, 신고를 받았어요. */
export function Toast({ open, children, onClose, duration = 2500, icon = <CircleCheck />, className }: ToastProps) {
  useEffect(() => {
    if (!open || !duration) return;
    const t = setTimeout(() => onClose?.(), duration);
    return () => clearTimeout(t);
  }, [open, duration, onClose]);
  return (
    <div role="status" aria-live="polite" className={cn('pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4', className)}>
      {open ? (
        <div className="inline-flex items-center gap-2 rounded-full bg-fg px-5 py-3 text-label font-semibold text-bg shadow-lg motion-safe:animate-[plavel-rise_200ms_var(--ease-out)] [&_svg]:size-5 [&_svg]:text-success">
          {icon}
          {children}
        </div>
      ) : null}
    </div>
  );
}
