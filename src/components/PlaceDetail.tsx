import { CircleAlert, Navigation } from 'lucide-react';
import { Badge } from './Badge';
import { Button } from './Button';
import { MapPin } from './MapPin';

export type PlaceDetailProps = {
  order: number;
  name: string;
  meta: string;
  open?: boolean;
  onReport?: () => void;
};

/** 바텀시트·사이드 패널 안에 들어가는 장소 상세 내용. */
export function PlaceDetail({ order, name, meta, open = true, onReport }: PlaceDetailProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <MapPin order={order} size="sm" className="shadow-none" />
        <span className="text-subtitle text-fg">{name}</span>
      </div>
      <span className="text-secondary text-fg-secondary">{meta}</span>
      <div>{open ? <Badge tone="success">영업 중</Badge> : <Badge tone="danger">휴무일</Badge>}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" icon={<Navigation />}>길찾기</Button>
        <Button size="sm" variant="secondary" icon={<CircleAlert />} onClick={onReport}>정보가 틀려요</Button>
      </div>
    </div>
  );
}
