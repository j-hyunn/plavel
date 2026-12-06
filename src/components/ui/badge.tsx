import * as React from 'react';
import { Slot } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/** 장소·일정 옆 한두 단어 상태 표시. 색은 의미가 있을 때만. */
export const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-caption font-semibold whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3.5",
  {
    variants: {
      tone: {
        /** 이동 시간 등 */
        neutral: 'bg-surface-sunken text-fg-secondary',
        /** 추천 */
        accent: 'bg-accent-soft text-accent-soft-fg',
        /** 출처(영상) */
        primary: 'bg-primary-soft text-primary-soft-fg',
        success: 'bg-success-soft text-success-fg',
        warning: 'bg-warning-soft text-warning-fg',
        danger: 'bg-danger-soft text-danger-fg',
        outline: 'border border-line text-fg-secondary',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export type BadgeProps = React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean };

export function Badge({ className, tone, asChild = false, ...props }: BadgeProps) {
  const Comp = asChild ? Slot.Root : 'span';
  return <Comp data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props} />;
}
