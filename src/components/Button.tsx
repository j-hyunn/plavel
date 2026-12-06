import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary: 화면의 목적인 행동 하나 · secondary: 보조 · ghost: 글자 버튼 */
  variant?: 'primary' | 'secondary' | 'ghost';
  /** md: 높이 52 · sm: 높이 40 */
  size?: 'md' | 'sm';
  /** 글자 왼쪽 아이콘 (lucide-react) */
  icon?: ReactNode;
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
        size === 'md' ? 'h-13 text-body-strong' : 'h-10 text-label font-semibold',
        variant === 'ghost' ? 'px-3' : size === 'md' ? 'px-6' : 'px-4',
        variants[variant],
        '[&_svg]:size-5 [&_svg]:shrink-0',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
