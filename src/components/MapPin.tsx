import { cn } from '@/lib/utils';

export type MapPinProps = {
  /** 하루 동선 안의 순서 */
  order: number;
  selected?: boolean;
  /** '전체 보기'에서 날짜별 색을 쓸 때 (1~7) */
  day?: number;
  size?: 'md' | 'sm';
  onClick?: () => void;
  className?: string;
};

const dayBg = ['bg-day-1', 'bg-day-2', 'bg-day-3', 'bg-day-4', 'bg-day-5', 'bg-day-6', 'bg-day-7'];

/** 지도 장소 핀. 기본은 코랄, 선택되면 블루로 커집니다. 흰 번호는 굵게 13px 이상. */
export function MapPin({ order, selected = false, day, size = 'md', onClick, className }: MapPinProps) {
  const color = selected ? 'bg-map-pin-selected' : day ? dayBg[(day - 1) % 7] : 'bg-map-pin';
  const dim = selected ? 'size-10 text-base' : size === 'sm' ? 'size-7 text-[13px]' : 'size-8 text-sm';
  return (
    <button
      type="button"
      aria-label={`${order}번 장소`}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center rounded-full border-2 border-white font-bold text-map-pin-fg shadow-md transition-transform duration-150 hover:scale-110',
        dim,
        color,
        className,
      )}
    >
      {order}
    </button>
  );
}
