import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export type PlaceChoiceProps = {
  name: string;
  /** 한 줄 설명. 예: "평점 4.5 국수, 앞 장소에서 걸어서 5분" */
  meta?: string;
  /** 예: 12:00–13:00 */
  time?: string;
  /** Badge 들 */
  badges?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
};

/** 장소 상세의 "다른 곳으로 바꾸기" 후보 한 줄. 누르면 그곳으로 바꿈 */
export function PlaceChoice({ name, meta, time, badges, disabled, onClick }: PlaceChoiceProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 rounded-lg border border-line-subtle bg-surface p-3 text-left transition-colors duration-150 hover:bg-surface-hover',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50',
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-body-strong text-fg">{name}</span>
          {time ? <span className="shrink-0 text-caption text-fg-tertiary">{time}</span> : null}
        </div>
        {meta ? <span className="text-caption text-fg-secondary">{meta}</span> : null}
        {badges ? <div className="flex flex-wrap gap-1.5">{badges}</div> : null}
      </div>
      <ArrowRight className="size-4 shrink-0 text-fg-tertiary" aria-hidden />
    </button>
  );
}
