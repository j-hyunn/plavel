import { Check } from 'lucide-react';
import { Badge } from './Badge';
import { cn } from './cn';

export type PriceOptionProps = {
  /** 예: 수정 5회 */
  name: string;
  /** 예: 1,900원 */
  price: string;
  /** 예: 하루씩 다섯 번 고칠 수 있어요 */
  description?: string;
  recommended?: boolean;
  selected: boolean;
  onSelect: () => void;
  /** 업그레이드면 차액. 예: +1,000원 */
  difference?: string;
  disabled?: boolean;
};

/** 결제 화면의 여행 이용권 하나. 셋을 나란히(모바일은 세로로) 두고 하나를 고릅니다. */
export function PriceOption({ name, price, description, recommended, selected, onSelect, difference, disabled }: PriceOptionProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'relative flex w-full cursor-pointer flex-col items-start gap-1 rounded-xl border-2 bg-surface-raised p-4 text-left transition-[border-color,box-shadow] duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'disabled:cursor-default disabled:opacity-50',
        selected ? 'border-primary shadow-md' : 'border-line-subtle hover:border-line hover:shadow-sm',
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className="text-body-strong text-fg">{name}</span>
          {recommended ? <Badge tone="accent">추천</Badge> : null}
        </span>
        <span className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-primary bg-primary text-on-primary' : 'border-line')}>
          {selected ? <Check size={14} strokeWidth={3} /> : null}
        </span>
      </span>
      <span className="text-large-title text-fg">{price}</span>
      {difference ? <span className="text-label font-semibold text-primary">지금은 차액 {difference}만</span> : null}
      {description ? <span className="text-secondary text-fg-secondary">{description}</span> : null}
    </button>
  );
}
