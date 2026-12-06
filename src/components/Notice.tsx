import type { ReactNode } from 'react';
import { CloudRain, Info, Sparkles, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from './ui/alert';
import { cn } from '@/lib/utils';

export type NoticeProps = {
  /** weather: 비 오는 날 대안 · taste: 취향 반영 이유 · warning: 예산 초과·환불 불가 · info: 일반 안내 */
  kind?: 'info' | 'weather' | 'taste' | 'warning';
  title?: string;
  children: ReactNode;
  /** 오른쪽 행동. 예: <Button size="sm" variant="outline">실내로 바꾸기</Button> */
  action?: ReactNode;
  className?: string;
};

const ICONS = { info: Info, weather: CloudRain, taste: Sparkles, warning: TriangleAlert };

/** 일정·예산·결제 화면 안의 한 줄 안내 (shadcn Alert 위). 날씨 대안, 취향 반영 이유, 예산 초과, 환불 불가에 씁니다. */
export function Notice({ kind = 'info', title, children, action, className }: NoticeProps) {
  const Icon = ICONS[kind];
  return (
    <Alert variant={kind} className={cn(action && 'sm:grid-cols-[auto_1fr_auto]', className)}>
      <Icon />
      {title ? <AlertTitle>{title}</AlertTitle> : null}
      <AlertDescription className={cn(!title && 'row-start-1')}>{children}</AlertDescription>
      {action ? <div className="col-start-2 mt-2 sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:mt-0 sm:self-center">{action}</div> : null}
    </Alert>
  );
}
