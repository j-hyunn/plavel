import type { ReactNode } from 'react';
import { CloudRain, Info, Sparkles, TriangleAlert } from 'lucide-react';
import { cn } from './cn';

export type NoticeProps = {
  /** weather: 비 오는 날 대안 · taste: 취향 반영 이유 · warning: 예산 초과·환불 불가 · info: 일반 안내 */
  kind?: 'info' | 'weather' | 'taste' | 'warning';
  title?: string;
  children: ReactNode;
  /** 오른쪽 행동. 예: <Button size="sm" variant="secondary">실내로 바꾸기</Button> */
  action?: ReactNode;
  className?: string;
};

const KINDS = {
  info: { Icon: Info, box: 'bg-surface-sunken', icon: 'text-fg-secondary' },
  weather: { Icon: CloudRain, box: 'bg-primary-soft', icon: 'text-primary-soft-fg' },
  taste: { Icon: Sparkles, box: 'bg-accent-soft', icon: 'text-accent-soft-fg' },
  warning: { Icon: TriangleAlert, box: 'bg-warning-soft', icon: 'text-warning-fg' },
};

/** 일정·예산·결제 화면 안의 한 줄 안내. 날씨 대안, 취향 반영 이유, 예산 초과, 환불 불가에 씁니다. */
export function Notice({ kind = 'info', title, children, action, className }: NoticeProps) {
  const { Icon, box, icon } = KINDS[kind];
  return (
    <div role={kind === 'warning' ? 'alert' : undefined} className={cn('flex flex-wrap items-center gap-3 rounded-lg px-4 py-3', box, className)}>
      <Icon size={20} className={cn('shrink-0 self-start', icon)} />
      <div className="flex min-w-0 flex-1 basis-48 flex-col">
        {title ? <span className="text-label font-semibold text-fg">{title}</span> : null}
        <span className="text-secondary text-fg-secondary">{children}</span>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
