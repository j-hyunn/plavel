import { BedDouble, Coffee, Landmark, MapPin as MapPinIcon, ShoppingBag, TrainFront, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import type { PlaceCategory } from '@/lib/places/types';
import { cn } from '@/lib/utils';

export type MapPinProps = {
  /** 하루 동선 안의 순서(오른쪽 위 작은 번호 배지) */
  order: number;
  /** 장소 종류. 동그라미 안 아이콘(식당·카페·관광지…). 없으면 번호만 크게 */
  category?: PlaceCategory;
  selected?: boolean;
  /** '전체 보기'에서 날짜별 색을 쓸 때 (1~7) */
  day?: number;
  size?: 'md' | 'sm';
  onClick?: () => void;
  className?: string;
};

const dayBg = ['bg-day-1', 'bg-day-2', 'bg-day-3', 'bg-day-4', 'bg-day-5', 'bg-day-6', 'bg-day-7'];

/** 장소 종류 아이콘(지도 핀·목록에서 같이 씀) */
export const CATEGORY_ICON: Record<PlaceCategory, LucideIcon> = {
  관광지: Landmark,
  식당: UtensilsCrossed,
  카페: Coffee,
  쇼핑: ShoppingBag,
  숙소: BedDouble,
  교통: TrainFront,
  기타: MapPinIcon,
};

/**
 * 지도 장소 핀. 코랄 동그라미 안에 종류 아이콘, 오른쪽 위에 순서 번호 배지(일정 목록 번호와 같음).
 * 고르면 블루로 커집니다. 종류가 없으면 번호만 크게(예전 모양).
 * onClick이 있으면 누를 수 있는 버튼, 없으면 보여 주기만.
 */
export function MapPin({ order, category, selected = false, day, size = 'md', onClick, className }: MapPinProps) {
  const color = selected ? 'bg-map-pin-selected' : day ? dayBg[(day - 1) % 7] : 'bg-map-pin';
  const dim = selected ? 'size-11 [&>svg]:size-5' : size === 'sm' ? 'size-7 text-[13px] [&>svg]:size-3.5' : 'size-9 text-sm [&>svg]:size-[18px]';
  const Icon = category ? CATEGORY_ICON[category] : null;
  const look = cn(
    'relative inline-flex items-center justify-center rounded-full border-2 border-white font-bold text-map-pin-fg shadow-[0_2px_8px_rgb(0_0_0/0.25)] transition-[width,height,background-color] duration-150',
    dim,
    color,
  );
  const body = Icon ? (
    <>
      <Icon strokeWidth={2.25} aria-hidden />
      <span
        className={cn(
          'absolute -top-1.5 -right-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-white bg-surface-raised px-1 text-[11px] leading-none font-bold tabular-nums shadow-sm',
          selected ? 'text-primary' : 'text-fg',
        )}
      >
        {order}
      </span>
    </>
  ) : (
    order
  );
  if (!onClick) {
    return <span className={cn(look, className)}>{body}</span>;
  }
  return (
    <button
      type="button"
      aria-label={`${order}번 장소`}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(look, 'cursor-pointer hover:scale-110', className)}
    >
      {body}
    </button>
  );
}
