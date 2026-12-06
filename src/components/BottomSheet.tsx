import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type BottomSheetProps = { children: ReactNode; className?: string };

/** 모바일 웹(1024px 미만) 전용. 지도에서 장소를 누르면 아래에서 올라옵니다. */
export function BottomSheet({ children, className }: BottomSheetProps) {
  return (
    <section
      aria-label="장소 상세"
      className={cn('rounded-t-xl border-t border-line-subtle bg-surface-raised px-5 pt-2 pb-5 shadow-lg', className)}
    >
      <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-line" />
      {children}
    </section>
  );
}
