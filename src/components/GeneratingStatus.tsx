import { Check } from 'lucide-react';
import { cn } from './cn';

export type GeneratingStep = { label: string; state: 'done' | 'active' | 'pending' };

export type GeneratingStatusProps = {
  steps: GeneratingStep[];
  /** 예: 보통 30초 안팎 걸려요 */
  hint?: string;
  className?: string;
};

/** AI가 계획을 만드는 동안의 단계별 진행 표시. 로고 그라데이션을 쓰는 몇 안 되는 자리입니다. */
export function GeneratingStatus({ steps, hint = '보통 30초 안팎 걸려요', className }: GeneratingStatusProps) {
  const done = steps.filter((s) => s.state === 'done').length;
  const pct = Math.round(((done + 0.5) / steps.length) * 100);
  return (
    <div role="status" aria-live="polite" className={cn('flex flex-col gap-4 rounded-xl bg-surface-raised p-5 shadow-sm dark:border dark:border-line-subtle', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-subtitle text-fg">여행 계획을 만들고 있어요</span>
        <span className="shrink-0 text-caption text-fg-tertiary">{hint}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-sunken">
        <div
          className="h-full rounded-full bg-brand-gradient bg-[length:200%_100%] transition-[width] duration-500 motion-safe:animate-[plavel-shimmer_1.6s_linear_infinite]"
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((s) => (
          <li key={s.label} className={cn('flex items-center gap-2 text-label', s.state === 'pending' ? 'text-fg-tertiary' : 'text-fg')}>
            <span
              className={cn(
                'inline-flex size-5 shrink-0 items-center justify-center rounded-full',
                s.state === 'done' && 'bg-primary text-on-primary',
                s.state === 'active' && 'border-2 border-primary border-t-transparent motion-safe:animate-spin',
                s.state === 'pending' && 'border-2 border-line',
              )}
            >
              {s.state === 'done' ? <Check size={12} strokeWidth={3} /> : null}
            </span>
            <span className={s.state === 'active' ? 'font-semibold' : undefined}>{s.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
