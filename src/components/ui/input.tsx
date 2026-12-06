import * as React from 'react';
import { cn } from '@/lib/utils';

/** 한 줄 입력칸. 높이 44, 알약형, 글자 16(모바일 확대 방지). */
export function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-11 w-full min-w-0 rounded-full border border-input bg-surface px-4 text-body text-fg outline-none transition-colors',
        'placeholder:text-fg-placeholder focus-visible:border-focus focus-visible:ring-3 focus-visible:ring-primary-soft',
        'disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-fg-disabled',
        'aria-invalid:border-danger aria-invalid:ring-danger-soft',
        className,
      )}
      {...props}
    />
  );
}
