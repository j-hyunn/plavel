import type { ReactNode } from 'react';
import { cn } from './cn';

export type BadgeProps = {
  /** accent: 추천 · primary: 출처(영상) · success/warning/danger: 검증 결과 · neutral: 이동 시간 등 */
  tone?: 'neutral' | 'accent' | 'primary' | 'success' | 'warning' | 'danger';
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
};

const tones = {
  neutral: 'bg-surface-sunken text-fg-secondary',
  accent: 'bg-accent-soft text-accent-soft-fg',
  primary: 'bg-primary-soft text-primary-soft-fg',
  success: 'bg-success-soft text-success-fg',
  warning: 'bg-warning-soft text-warning-fg',
  danger: 'bg-danger-soft text-danger-fg',
};

/** 장소·일정 옆 한두 단어 상태 표시. 색은 의미가 있을 때만. */
export function Badge({ tone = 'neutral', icon, children, className }: BadgeProps) {
  return (
    <span className={cn('inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-caption font-semibold [&_svg]:size-3.5', tones[tone], className)}>
      {icon}
      {children}
    </span>
  );
}
