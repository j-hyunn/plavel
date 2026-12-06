import * as React from 'react';
import { Slot } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/**
 * 크기는 쓰는 곳으로 정합니다 (2026-12-06 결정).
 * lg 52: 화면당 하나뿐인 주 행동 · default 44: 대화상자·폼·상단 바 · sm 36: 카드·패널 안
 * 모양은 알약형, 주 버튼(default)은 한 화면에 하나만.
 */
export const buttonVariants = cva(
  [
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full whitespace-nowrap',
    'transition-[background-color,border-color,transform] duration-150 active:scale-[0.97]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    'disabled:pointer-events-none disabled:border-transparent disabled:bg-surface-sunken disabled:text-fg-disabled',
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        /** 주 버튼: 블루 */
        default: 'bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed',
        /** 보조: 흰 바탕 + 테두리 */
        outline: 'border border-line bg-surface text-fg hover:bg-surface-hover',
        /** 보조(옅은 회색 채움) */
        secondary: 'bg-muted text-fg hover:bg-surface-hover',
        /** 아이콘 버튼·목록 안 행동 */
        ghost: 'text-fg-secondary hover:bg-surface-hover hover:text-fg',
        /** 위험: 삭제 등 */
        destructive: 'bg-danger-soft text-danger-fg hover:brightness-95',
        /** 글자 링크 */
        link: 'h-auto px-1 text-link underline-offset-4 hover:underline active:scale-100',
      },
      size: {
        lg: "h-13 px-6 text-body-strong [&_svg:not([class*='size-'])]:size-5",
        default: "h-11 px-5 text-label font-semibold [&_svg:not([class*='size-'])]:size-[18px]",
        sm: "h-9 px-4 text-label font-semibold [&_svg:not([class*='size-'])]:size-4",
        /** 아이콘만 (44×44, 누름 영역 기준) */
        icon: "size-11 [&_svg:not([class*='size-'])]:size-5",
        'icon-sm': "size-9 [&_svg:not([class*='size-'])]:size-[18px]",
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** 자식 요소(예: <a>)를 버튼 모양으로 */
    asChild?: boolean;
  };

export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? 'button')}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
