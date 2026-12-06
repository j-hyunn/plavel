'use client';

import type { ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** 아래 버튼들. 주 버튼은 오른쪽(모바일은 아래) */
  actions?: ReactNode;
  className?: string;
};

/** 대화상자. 모바일 웹은 아래에서 올라오는 시트, 데스크톱은 가운데 창. Esc·바깥 누르기로 닫힘. */
export function Dialog({ open, onClose, title, description, children, actions, className }: DialogProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="absolute inset-0 -z-10 bg-overlay" aria-hidden />
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        className={cn(
          'flex max-h-[90vh] w-full flex-col gap-4 overflow-y-auto rounded-t-xl bg-surface-raised p-5 pb-6 shadow-lg outline-none',
          'lg:max-w-md lg:rounded-xl dark:border dark:border-line-subtle',
          className,
        )}
      >
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id={`${id}-t`} className="text-title text-fg">{title}</h2>
            {description ? <p className="text-secondary text-fg-secondary">{description}</p> : null}
          </div>
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="-mt-1 -mr-1 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
          >
            <X size={20} />
          </button>
        </div>
        {children}
        {actions ? <div className="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end">{actions}</div> : null}
      </div>
    </div>
  );
}
