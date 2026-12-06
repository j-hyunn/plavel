import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/** 화면 안의 한 줄 안내 바탕. 플래블 안내(날씨·취향·경고)는 Notice가 이걸 씁니다. */
export const alertVariants = cva(
  "relative grid w-full grid-cols-[auto_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg px-4 py-3 [&>svg]:size-5 [&>svg]:translate-y-0.5",
  {
    variants: {
      variant: {
        info: 'bg-surface-sunken [&>svg]:text-fg-secondary',
        weather: 'bg-primary-soft [&>svg]:text-primary-soft-fg',
        taste: 'bg-accent-soft [&>svg]:text-accent-soft-fg',
        warning: 'bg-warning-soft [&>svg]:text-warning-fg',
        destructive: 'bg-danger-soft [&>svg]:text-danger-fg',
      },
    },
    defaultVariants: { variant: 'info' },
  },
);

export function Alert({ className, variant, ...props }: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role={variant === 'warning' || variant === 'destructive' ? 'alert' : undefined}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="alert-title" className={cn('col-start-2 text-label font-semibold text-fg', className)} {...props} />;
}

export function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="alert-description" className={cn('col-start-2 text-secondary text-fg-secondary', className)} {...props} />;
}
