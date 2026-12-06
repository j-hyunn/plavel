'use client';

import * as React from 'react';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

/** 탭 (Radix Tabs: 화살표 키 이동 포함). 모양은 회색 알약 안의 흰 알약. */
export function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn('flex flex-col gap-3', className)} {...props} />;
}

export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn('flex gap-1 rounded-full bg-muted p-1', className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'group inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full text-label text-fg-secondary transition-colors duration-150',
        'hover:bg-surface-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-focus',
        'data-[state=active]:bg-surface-raised data-[state=active]:font-semibold data-[state=active]:text-fg data-[state=active]:shadow-sm',
        '[&_svg]:size-[18px] data-[state=active]:[&_svg]:stroke-[2.5] data-[state=active]:[&_svg]:text-primary',
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn('outline-none', className)} {...props} />;
}
