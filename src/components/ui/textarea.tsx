import * as React from 'react';
import { cn } from '@/lib/utils';

/** 여러 줄 입력칸. 모서리 16. */
export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'min-h-20 w-full resize-none rounded-lg border border-input bg-surface p-3 text-body text-fg outline-none transition-colors',
        'placeholder:text-fg-placeholder focus-visible:border-focus focus-visible:ring-3 focus-visible:ring-primary-soft',
        'disabled:cursor-not-allowed disabled:bg-surface-sunken aria-invalid:border-danger',
        className,
      )}
      {...props}
    />
  );
}
