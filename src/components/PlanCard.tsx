import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export type PlanCardProps = {
  /** 예: 도쿄 여행 일정 */
  title: string;
  /** 예: 12/19(토)–12/20(일) · 1박 2일 */
  dates: string;
  /** 예: 장소 9곳 · 1인 약 45만 원(추정) */
  meta?: string;
  /** 수정으로 바뀐 날 안내. 예: 2일차 바뀜 */
  badge?: string;
  /** 지난 버전이라 열 수 없음(최신 일정만 열림) */
  stale?: boolean;
  onClick?: () => void;
  className?: string;
};

/**
 * 대화 속 일정 카드. 누르면 결과 화면(지도·일정·예산·예약)이 열립니다.
 * 카드 모양(테두리·바탕)은 두되 아이콘 칸·그림자 없이 글자 두 줄과 화살표만(마우스를 올리면 테두리·바탕만 조금 진하게).
 * 모바일은 화면이 넘어가고, 데스크톱은 오른쪽에서 밀려 나옵니다(TripLayout).
 */
export function PlanCard({ title, dates, meta, badge, stale, onClick, className }: PlanCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={stale}
      className={cn(
        'group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-line-subtle bg-surface-raised px-4 py-3.5 text-left transition-[border-color,background-color] duration-150',
        'hover:border-line hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'disabled:cursor-default disabled:opacity-50 disabled:hover:border-line-subtle disabled:hover:bg-surface-raised',
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-body-strong text-fg">{title}</span>
          {stale ? <span className="shrink-0 text-caption text-fg-tertiary">지난 일정</span> : badge ? <span className="shrink-0 text-caption text-primary">{badge}</span> : null}
        </span>
        {/* 좁으면 날짜와 요약 사이에서만 줄바꿈(금액 중간에서 끊기지 않게) */}
        <span className="text-secondary text-fg-secondary">
          <span className="whitespace-nowrap">{dates}</span>
          {meta ? (
            <>
              {' · '}
              <span className="whitespace-nowrap">{meta}</span>
            </>
          ) : null}
        </span>
      </span>
      {stale ? null : (
        <ChevronRight
          aria-hidden
          className="size-5 shrink-0 text-fg-tertiary transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-fg motion-reduce:transition-none"
        />
      )}
    </button>
  );
}
