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

/**
 * 지도 장소 핀. 기본은 코랄, 선택되면 블루로 커집니다. 흰 번호는 굵게 13px 이상.
 * onClick이 있으면 누를 수 있는 버튼, 없으면 번호만 보여 주는 표시(일정 카드 왼쪽 순서 핀).
 */
export function MapPin({ order, selected = false, day, size = 'md', onClick, className }: MapPinProps) {
  const color = selected ? 'bg-map-pin-selected' : day ? dayBg[(day - 1) % 7] : 'bg-map-pin';
  const dim = selected ? 'size-10 text-base' : size === 'sm' ? 'size-7 text-[13px]' : 'size-8 text-sm';
  const look = cn('inline-flex items-center justify-center rounded-full border-2 border-white font-bold text-map-pin-fg shadow-md', dim, color);
  if (!onClick) {
    return <span className={cn(look, className)}>{order}</span>;
  }
  return (
    <button
      type="button"
      aria-label={`${order}번 장소`}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(look, 'cursor-pointer transition-transform duration-150 hover:scale-110', className)}
    >
      {order}
    </button>
  );
}
