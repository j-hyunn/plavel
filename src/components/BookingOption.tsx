import { BedDouble, ExternalLink, Plane, Ticket } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { cn } from '@/lib/utils';

export type BookingOptionProps = {
  kind: 'flight' | 'hotel' | 'tour';
  /** 예: 대한항공 KE703 */
  title: string;
  /** 예: 12/20 09:10 인천 → 11:30 나리타 · 직항 */
  meta: string;
  /** 1인 가격 범위. 예: ₩ 310,000–360,000 */
  price: string;
  /** 왜 이 후보인지 한 줄 */
  reason?: string;
  recommended?: boolean;
  /** 예약 사이트 이름과 검색 결과 링크 */
  site: string;
  href: string;
  /** 가격 조회 시각. 예: 10:00 기준 */
  checkedAt?: string;
  className?: string;
};

const KIND = { flight: { Icon: Plane, label: '항공' }, hotel: { Icon: BedDouble, label: '숙소' }, tour: { Icon: Ticket, label: '투어' } };

/** 예약 탭의 항공·숙소·투어 후보 하나. "예약하기"는 예약 사이트 검색 결과로 나갑니다(결제는 사용자가). */
export function BookingOption({ kind, title, meta, price, reason, recommended, site, href, checkedAt, className }: BookingOptionProps) {
  const { Icon, label } = KIND[kind];
  return (
    <Card className={cn('transition-shadow duration-150 hover:shadow-md', recommended && 'ring-2 ring-accent', className)}>
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-fg-secondary" role="img" aria-label={label}>
          <Icon size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-body-strong text-fg">{title}</span>
            {recommended ? <Badge tone="accent">추천</Badge> : null}
          </div>
          <span className="text-secondary text-fg-secondary">{meta}</span>
          {reason ? <span className="text-secondary text-fg">{reason}</span> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-numeric text-fg">{price}</span>
          <span className="text-caption text-fg-tertiary">1인{checkedAt ? ` · ${checkedAt}` : ''}</span>
        </div>
        <Button asChild size="sm">
          <a href={href} target="_blank" rel="noreferrer">{site}에서 예약하기 <ExternalLink /></a>
        </Button>
      </div>
    </Card>
  );
}
