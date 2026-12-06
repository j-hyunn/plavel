import type { ReactNode } from 'react';
import { MapPin } from './MapPin';

export type PlaceCardProps = {
  order: number;
  name: string;
  /** 예: 09:30–10:30 */
  time?: string;
  /** 예: 사원 · 아사쿠사 */
  meta?: string;
  /** Badge 들 */
  badges?: ReactNode;
  /** 다음 장소까지 이동 (예: 도보 8분) */
  moveToNext?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
};

/** 일정 탭의 한 칸. 왼쪽 번호 핀이 지도 핀과 같은 번호를 씁니다. */
export function PlaceCard({ order, name, time, meta, badges, moveToNext, selected, onClick }: PlaceCardProps) {
  return (
    <div className="flex gap-3">
      <div className="flex w-10 shrink-0 flex-col items-center gap-1">
        <MapPin order={order} selected={selected} size="md" onClick={onClick} className="shadow-none" />
        {moveToNext ? <span className="w-0.5 flex-1 rounded-full bg-line-subtle" /> : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          onClick={onClick}
          className="flex cursor-pointer flex-col gap-2 rounded-xl bg-surface-raised p-4 text-left shadow-sm transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dark:border dark:border-line-subtle"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-subtitle text-fg">{name}</span>
            {time ? <span className="shrink-0 text-caption text-fg-tertiary">{time}</span> : null}
          </div>
          {meta ? <span className="text-secondary text-fg-secondary">{meta}</span> : null}
          {badges ? <div className="flex flex-wrap gap-2">{badges}</div> : null}
        </button>
        {moveToNext ? <div className="flex items-center gap-1 py-2 text-caption text-fg-tertiary [&_svg]:size-3.5">{moveToNext}</div> : null}
      </div>
    </div>
  );
}
