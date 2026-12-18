import type { ReactNode } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

export type PlaceCardProps = {
  order: number;
  name: string;
  /** 예: 09:30–10:30. 앞은 왼쪽 시각 칸에 크게, 뒤는 그 아래 작게 */
  time?: string;
  /** 예: 사원 · 아사쿠사 */
  meta?: string;
  /** 영업시간 한 줄(원문). 예: "09:00~18:00 · 쉬는 날: 매주 월요일" */
  hours?: string | null;
  /** Badge 들 */
  badges?: ReactNode;
  /** 다음 장소까지 이동 (예: 도보 8분). 세로선 위 알약으로 보임 */
  moveToNext?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  /** 고른 칸 안에서 아래로 펼쳐 보일 내용(모바일 장소 상세). 이름 줄을 다시 누르면 접힘 */
  expanded?: ReactNode;
};

/** 타임라인 세 칸: 시각 · 세로선(번호 점) · 내용. 일정 탭의 공항·숙소 줄도 같은 칸을 씀 */
export const TIMELINE_COLS = 'grid grid-cols-[3rem_1.75rem_minmax(0,1fr)] gap-x-2';

/**
 * 일정 탭의 한 칸(타임라인). 상자 없이 왼쪽 시각, 가운데 세로선 위 번호 점(지도 핀 번호와 같음), 오른쪽 이름·종류.
 * 다음 장소까지 이동은 세로선 옆 작은 알약. 누르면(오른쪽 내용) 장소 상세가 열리고, 고른 칸은 옅은 파랑 바탕.
 */
export function PlaceCard({ order, name, time, meta, hours, badges, moveToNext, selected, onClick, expanded }: PlaceCardProps) {
  const [start, end] = time ? time.split(/[–~-]/).map((t) => t.trim()) : [];
  return (
    <div className={TIMELINE_COLS}>
      <div className="flex flex-col items-end pt-3.5 text-right">
        {start ? <span className="text-label text-fg tabular-nums">{start}</span> : null}
        {end ? <span className="text-caption text-fg-tertiary tabular-nums">{end}</span> : null}
      </div>
      <div className="flex flex-col items-center">
        <span className={cn('h-3 w-px', order > 1 && 'bg-line')} aria-hidden />
        <span
          className={cn(
            'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold tabular-nums transition-colors',
            selected ? 'bg-map-pin-selected text-map-pin-fg' : 'bg-map-pin text-map-pin-fg',
          )}
        >
          {order}
        </span>
        <span className={cn('w-px flex-1', moveToNext && 'bg-line')} aria-hidden />
      </div>
      <div className={cn('my-1 flex min-w-0 flex-col rounded-xl transition-colors', selected ? 'bg-primary-soft' : 'hover:bg-surface-hover')}>
        <button
          type="button"
          onClick={onClick}
          aria-pressed={selected}
          aria-expanded={expanded ? selected : undefined}
          className="flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-xl px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span className="text-body-strong text-fg">{name}</span>
          {meta ? <span className="text-secondary text-fg-secondary">{meta}</span> : null}
          {hours ? (
            <span className="flex items-start gap-1 text-caption text-fg-tertiary">
              <Clock size={14} className="mt-px shrink-0" />
              {hours}
            </span>
          ) : null}
          {badges ? <span className="mt-0.5 flex flex-wrap gap-1.5">{badges}</span> : null}
        </button>
        {selected && expanded ? <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1">{expanded}</div> : null}
      </div>
      {moveToNext ? (
        <>
          <span />
          <div className="flex justify-center">
            <span className="w-0 border-l border-dashed border-line" aria-hidden />
          </div>
          <div className="flex py-1.5 pl-3">
            <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5 rounded-full bg-surface-sunken px-2.5 py-1 text-caption text-fg-secondary [&_svg]:size-3.5">{moveToNext}</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
