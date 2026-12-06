import { ExternalLink, TicketsPlane } from 'lucide-react';
import { Badge } from './Badge';
import { cn } from './cn';

export type TourSlotProps = {
  /** 예: 하코네 일일 버스투어 */
  title: string;
  /** 예: 08:00–18:00 */
  time: string;
  /** 왜 투어를 권하는지. 예: 대중교통으로 가면 환승이 3번이에요 */
  reason?: string;
  /** 검색 링크 (v1은 제휴 없이 검색 결과로 연결) */
  links: Array<{ site: string; href: string }>;
  className?: string;
};

/** 일정 안의 투어 자리. 실제 상품이 아니라 "이 시간엔 투어로" 제안이라 점선 테두리로 구분합니다. */
export function TourSlot({ title, time, reason, links, className }: TourSlotProps) {
  return (
    <div className={cn('flex flex-col gap-3 rounded-xl border-2 border-dashed border-accent bg-accent-soft p-4', className)}>
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-accent-strong">
          <TicketsPlane size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-subtitle text-fg">{title}</span>
            <Badge tone="accent">투어 자리</Badge>
          </div>
          <span className="text-caption text-fg-tertiary">{time}</span>
          {reason ? <span className="text-secondary text-fg-secondary">{reason}</span> : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {links.map((l) => (
          <a
            key={l.site}
            href={l.href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-surface px-4 text-label text-fg transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus [&_svg]:size-4"
          >
            {l.site}에서 찾기 <ExternalLink />
          </a>
        ))}
      </div>
    </div>
  );
}
