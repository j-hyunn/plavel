import * as React from 'react';
import { cn } from '@/lib/utils';

/** 불러오는 동안 자리를 잡아 두는 회색 뼈대. */
export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="skeleton" aria-hidden className={cn('animate-pulse rounded-md bg-muted', className)} {...props} />;
}
