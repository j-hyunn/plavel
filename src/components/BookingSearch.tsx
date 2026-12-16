import type { ReactNode } from 'react';
import { BedDouble, BusFront, ExternalLink, Plane, Ticket, TrainFront } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { cn } from '@/lib/utils';

export type BookingSearchKind = 'flight' | 'lodging' | 'train' | 'bus' | 'tour';

export type BookingSearchLink = {
  /** 사이트 이름. 예: 네이버 항공권 */
  name: string;
  href: string;
  /** false면 사이트 첫 화면으로 열림(날짜·역은 거기서 고름) */
  prefilled?: boolean;
};

export type BookingSearchProps = {
  kind: BookingSearchKind;
  /** 예: 항공권, 숙소 3박 */
  title: string;
  /** 예: 인천 ↔ 도쿄 · 1/15(금)–1/17(일) · 2명 */
  meta: string;
  /** 1인 추정 금액. 예: 1인 약 32만 원 */
  price?: ReactNode;
  /** 사이트에서 직접 골라야 하는 것 한 줄 */
  note?: string;
  /** 첫 사이트가 주 버튼, 나머지는 테두리 버튼 */
  links: BookingSearchLink[];
  /** 누른 사이트(클릭 기록용, 6.11) */
  onOpen?: (link: BookingSearchLink) => void;
  className?: string;
};

const KIND: Record<BookingSearchKind, { Icon: typeof Plane; label: string }> = {
  flight: { Icon: Plane, label: '항공' },
  lodging: { Icon: BedDouble, label: '숙소' },
  train: { Icon: TrainFront, label: '기차' },
  bus: { Icon: BusFront, label: '버스' },
  tour: { Icon: Ticket, label: '투어' },
};

/**
 * 예약 탭의 한 항목(항공·숙소·KTX·투어). 버튼은 예약 사이트의 검색 결과로 새 창에서 나갑니다(결정 12: 결제는 사용자가 직접).
 * 날짜·도시가 채워지지 않는 사이트는 버튼에 "첫 화면" 표시.
 */
export function BookingSearch({ kind, title, meta, price, note, links, onOpen, className }: BookingSearchProps) {
  const { Icon, label } = KIND[kind];
  return (
    <Card className={className}>
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-fg-secondary" role="img" aria-label={label}>
          <Icon size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-body-strong text-fg">{title}</span>
            {price ? <span className="text-secondary text-fg-secondary">{price}</span> : null}
          </div>
          <span className="text-secondary text-fg-secondary">{meta}</span>
          {note ? <span className="text-caption text-fg-tertiary">{note}</span> : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {links.map((l, i) => (
          <Button key={l.href} asChild size="sm" variant={i === 0 ? 'default' : 'outline'}>
            <a href={l.href} target="_blank" rel="noreferrer" onClick={() => onOpen?.(l)}>
              {l.name}
              {l.prefilled === false ? <Badge tone="neutral">첫 화면</Badge> : null}
              <ExternalLink />
            </a>
          </Button>
        ))}
      </div>
    </Card>
  );
}
