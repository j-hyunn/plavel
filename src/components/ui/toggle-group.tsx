'use client';

import * as React from 'react';
import { Toggle as TogglePrimitive, ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/** 칩 모양 (Toggle·ToggleGroup 공통). 선택되면 옅은 블루, 아이콘 선이 굵어집니다. */
export const chipVariants = cva([
  'inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-line bg-surface px-4 text-label text-fg whitespace-nowrap',
  'transition-[background-color,transform] duration-150 hover:bg-surface-hover active:scale-[0.97]',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
  'disabled:pointer-events-none disabled:text-fg-disabled',
  'data-[state=on]:border-transparent data-[state=on]:bg-primary-soft data-[state=on]:text-primary-soft-fg',
  '[&_svg]:size-4 data-[state=on]:[&_svg]:stroke-[2.5]',
]);

export function Toggle({ className, ...props }: React.ComponentProps<typeof TogglePrimitive.Root>) {
  return <TogglePrimitive.Root data-slot="toggle" className={cn(chipVariants(), className)} {...props} />;
}

export function ToggleGroup({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return <ToggleGroupPrimitive.Root data-slot="toggle-group" className={cn('flex flex-wrap gap-2', className)} {...props} />;
}

export function ToggleGroupItem({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return <ToggleGroupPrimitive.Item data-slot="toggle-group-item" className={cn(chipVariants(), className)} {...props} />;
}
