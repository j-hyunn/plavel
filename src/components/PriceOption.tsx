'use client';

import type { ComponentProps } from 'react';
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import { Check } from 'lucide-react';
import { Badge } from './ui/badge';
import { RadioGroup } from './ui/radio-group';
import { cn } from '@/lib/utils';

/** 이용권 셋을 묶는 라디오 그룹. 화살표 키로 옮겨 다닙니다. */
export function PriceOptionGroup({ className, ...props }: ComponentProps<typeof RadioGroup>) {
  return <RadioGroup aria-label="여행 이용권" className={cn('gap-3 md:grid-cols-3', className)} {...props} />;
}

export type PriceOptionProps = {
  value: string;
  /** 예: 수정 5회 */
  name: string;
  /** 예: 1,900원 */
  price: string;
  /** 예: 큰 틀만 정하고 조금 고칠 때 */
  description?: string;
  recommended?: boolean;
  /** 업그레이드면 차액. 예: +1,000원 */
  difference?: string;
  disabled?: boolean;
};

/** 결제 화면의 여행 이용권 하나. PriceOptionGroup 안에 셋을 나란히(모바일은 세로로) 둡니다. */
export function PriceOption({ value, name, price, description, recommended, difference, disabled }: PriceOptionProps) {
  return (
    <RadioGroupPrimitive.Item
      value={value}
      disabled={disabled}
      className={cn(
        'group relative flex w-full cursor-pointer flex-col items-start gap-1 rounded-xl border-2 border-line-subtle bg-card p-4 text-left transition-[border-color,box-shadow] duration-150',
        'hover:border-line hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'data-[state=checked]:border-primary data-[state=checked]:shadow-md disabled:cursor-default disabled:opacity-50',
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className="text-body-strong text-fg">{name}</span>
          {recommended ? <Badge tone="accent">추천</Badge> : null}
        </span>
        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-line group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary group-data-[state=checked]:text-primary-foreground">
          <Check size={14} strokeWidth={3} className="hidden group-data-[state=checked]:block" />
        </span>
      </span>
      <span className="text-large-title text-fg">{price}</span>
      {difference ? <span className="text-label font-semibold text-primary">지금은 차액 {difference}만</span> : null}
      {description ? <span className="text-secondary text-fg-secondary">{description}</span> : null}
    </RadioGroupPrimitive.Item>
  );
}
