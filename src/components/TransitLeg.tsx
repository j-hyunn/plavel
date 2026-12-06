import { Bus, Car, Footprints, Plane, TrainFront, TramFront } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type TransitMode = 'walk' | 'subway' | 'bus' | 'train' | 'flight' | 'car';

const ICONS: Record<TransitMode, LucideIcon> = { walk: Footprints, subway: TramFront, bus: Bus, train: TrainFront, flight: Plane, car: Car };

export type TransitLegProps = {
  mode: TransitMode;
  /** 예: 야마노테선 · 12분 */
  label: string;
  /** 1인 요금. 예: ₩ 1,800 */
  cost?: string;
  /** 도시 간 이동(여러 도시 일주)이면 카드로 크게 보입니다 */
  cityMove?: { from: string; to: string; time: string };
  /** 무리한 이동 경고 */
  warning?: string;
  className?: string;
};

/** 일정 카드 사이의 이동 구간. 도시 간 이동은 별도 블록으로 보여 줍니다. */
export function TransitLeg({ mode, label, cost, cityMove, warning, className }: TransitLegProps) {
  const Icon = ICONS[mode];
  if (cityMove) {
    return (
      <div className={cn('flex items-center gap-3 rounded-xl border border-dashed border-line bg-surface-sunken p-4', className)}>
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-fg">
          <Icon size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-body-strong text-fg">{cityMove.from} → {cityMove.to}</span>
          <span className="text-secondary text-fg-secondary">{label} · {cityMove.time}</span>
        </div>
        {cost ? <span className="shrink-0 text-numeric text-fg">{cost}</span> : null}
      </div>
    );
  }
  return (
    <div className={cn('flex flex-wrap items-center gap-x-1.5 gap-y-1 py-2 text-caption text-fg-tertiary', className)}>
      <Icon size={14} />
      <span>{label}</span>
      {cost ? <span>· {cost}</span> : null}
      {warning ? <span className="rounded-full bg-warning-soft px-2 py-0.5 font-semibold text-warning-fg">{warning}</span> : null}
    </div>
  );
}
