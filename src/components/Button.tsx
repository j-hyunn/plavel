import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary: 화면의 목적인 행동 하나 · secondary: 보조 · ghost: 글자 버튼 */
  variant?: 'primary' | 'secondary' | 'ghost';
  /**
   * lg 52: 화면당 하나뿐인 주 행동(결제하고 시작하기, 화면 맨 아래 꽉 찬 버튼)
   * md 44: 기본. 대화상자·폼 버튼, 상단 바
   * sm 36: 카드·패널·안내 안의 행동(예약하기, 길찾기, 복사, 실내로 바꾸기)
   */
  size?: 'lg' | 'md' | 'sm';
  /** 글자 왼쪽 아이콘 (lucide-react) */
  icon?: ReactNode;
};

const sizes = {
  lg: 'h-13 px-6 text-body-strong [&_svg]:size-5',
  md: 'h-11 px-5 text-label font-semibold [&_svg]:size-[18px]',
  sm: 'h-9 px-4 text-label font-semibold [&_svg]:size-4',
};

const variants = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed',
  secondary: 'bg-surface text-fg border border-line hover:bg-surface-hover',
  ghost: 'bg-transparent text-link hover:underline',
};

/** 알약형 버튼. 주 버튼(primary)은 한 화면에 하나만 씁니다. */
export function Button({ variant = 'primary', size = 'md', icon, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2 rounded-full whitespace-nowrap',
        'transition-[background-color,transform] duration-150 active:scale-[0.97]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'disabled:cursor-default disabled:border-transparent disabled:bg-surface-sunken disabled:text-fg-disabled disabled:no-underline disabled:active:scale-100',
        sizes[size],
        variant === 'ghost' && 'px-3',
        variants[variant],
        '[&_svg]:shrink-0',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
