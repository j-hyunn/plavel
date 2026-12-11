'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Input } from './input';
import { Textarea } from './textarea';

/**
 * 입력칸 + 앞뒤 버튼·글자를 한 틀로 묶는 shadcn InputGroup.
 * 대화 입력창, 수정 요청 바처럼 "입력칸 안에 버튼이 있는" 곳에 씁니다.
 */
export function InputGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="input-group"
      role="group"
      className={cn(
        'group/input-group relative flex w-full min-w-0 items-center rounded-full border border-input bg-surface transition-colors',
        'has-[[data-slot=input-group-control]:focus-visible]:border-focus has-[[data-slot=input-group-control]:focus-visible]:ring-3 has-[[data-slot=input-group-control]:focus-visible]:ring-primary-soft',
        'has-[[data-slot=input-group-control][aria-invalid=true]]:border-danger',
        'has-[>textarea]:rounded-xl',
        // 위·아래 줄(block) 자리가 있으면 세로로 쌓는 상자: 첨부 칩(위) · 입력칸 · 버튼 줄(아래)
        'has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:rounded-xl',
        'has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:rounded-xl',
        className,
      )}
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  'flex shrink-0 cursor-text items-center gap-1 text-label text-fg-secondary select-none [&>svg:not([class*=size-])]:size-5',
  {
    variants: {
      align: {
        'inline-start': 'order-first pl-1.5',
        'inline-end': 'order-last pr-1.5',
        /** 입력칸 위 한 줄(첨부 칩 등) */
        'block-start': 'order-first w-full flex-wrap justify-start px-3 pt-3',
        /** 입력칸 아래 한 줄(첨부·게이지·보내기 버튼) */
        'block-end': 'order-last w-full justify-start px-2 pb-2',
      },
    },
    defaultVariants: { align: 'inline-start' },
  },
);

export function InputGroupAddon({
  className,
  align = 'inline-start',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        e.currentTarget.parentElement?.querySelector<HTMLElement>('[data-slot=input-group-control]')?.focus();
      }}
      {...props}
    />
  );
}

/** 입력칸 안의 버튼. 기본은 아이콘 36(icon-sm). */
export function InputGroupButton({
  size = 'icon-sm',
  variant = 'ghost',
  type = 'button',
  ...props
}: React.ComponentProps<typeof Button>) {
  return <Button data-slot="input-group-button" size={size} variant={variant} type={type} {...props} />;
}

export function InputGroupText({ className, ...props }: React.ComponentProps<'span'>) {
  return <span className={cn('flex items-center gap-1 text-label text-fg-secondary', className)} {...props} />;
}

export function InputGroupInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn('flex-1 rounded-none border-0 bg-transparent px-3 focus-visible:ring-0', className)}
      {...props}
    />
  );
}

export function InputGroupTextarea({ className, ...props }: React.ComponentProps<typeof Textarea>) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn('w-full flex-1 rounded-none border-0 bg-transparent focus-visible:ring-0 disabled:bg-transparent', className)}
      {...props}
    />
  );
}
