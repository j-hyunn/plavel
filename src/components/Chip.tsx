import type { ButtonHTMLAttributes, ReactElement } from 'react';
import { cloneElement, isValidElement } from 'react';
import { cn } from './cn';

export type ChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> & {
  /** 선택됨 */
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  /** lucide-react 아이콘. 선택되면 선이 굵어집니다 */
  icon?: ReactElement<{ strokeWidth?: number }>;
};

/** 조건(항공권 있음/아직, 동행, 예산)이나 빠른 답을 고르는 칩. */
export function Chip({ selected = false, onSelectedChange, icon, className, children, onClick, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={(e) => {
        onClick?.(e);
        onSelectedChange?.(!selected);
      }}
      className={cn(
        'inline-flex h-9 cursor-pointer items-center gap-1 rounded-full px-4 text-label',
        'transition-[background-color,transform] duration-150 active:scale-[0.97]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        '[&_svg]:size-4',
        selected
          ? 'border border-transparent bg-primary-soft text-primary-soft-fg'
          : 'border border-line bg-surface text-fg hover:bg-surface-hover',
        className,
      )}
      {...rest}
    >
      {isValidElement(icon) ? cloneElement(icon, { strokeWidth: selected ? 2.5 : 2 }) : null}
      {children}
    </button>
  );
}
