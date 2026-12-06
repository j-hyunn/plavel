import { CircleAlert, Navigation } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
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
      <span className="text-caption text-fg-tertiary">영업시간은 방문 전에 한 번 더 확인해 주세요.</span>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm"><Navigation />길찾기</Button>
        <Button size="sm" variant="outline" onClick={onReport}><CircleAlert />정보가 틀려요</Button>
      </div>
    </div>
  );
}
