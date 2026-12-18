import type { ReactNode } from 'react';
import { CircleAlert, Lightbulb, Navigation } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { MapPin } from './MapPin';

export type PlaceDetailProps = {
  order: number;
  name: string;
  /** 종류·시간 한 줄. 예: "식당 · 12:00–13:00" */
  meta?: string;
  /** 거기서 하는 것 한 줄(머리 줄과 함께 숨음. 일정 카드가 이미 보여 줌) */
  description?: string;
  /** 고른 이유 한 줄. 일정 카드 안에서 펼쳐도 보임 */
  reason?: string;
  /** 웨이팅·예약 같은 팁 한 줄. 일정 카드 안에서 펼쳐도 보임 */
  tip?: string;
  /** Badge 들(꼭 갈 곳·영상·영업시간 확인 등) */
  badges?: ReactNode;
  /** 아이콘 + 한 줄 정보(영업시간·평점·가격·주소·영상) */
  facts?: Array<{ icon: ReactNode; text: ReactNode }>;
  /** 영업 상태 배지. 주지 않으면 배지 없음 */
  open?: boolean;
  /** 길찾기(지도 앱의 그 장소). 없으면 버튼 없음 */
  mapUrl?: string | null;
  /** "정보가 틀려요"(6.5). 없으면 버튼 없음 */
  onReport?: () => void;
  /** 맨 아래(다른 곳으로 바꾸기 등) */
  children?: ReactNode;
  /** 이름·종류·설명·배지 줄을 뺌(일정 카드 안에서 펼칠 때, 카드가 이미 보여 줌) */
  hideHeader?: boolean;
};

/** 사이드 패널·일정 카드 안(펼침)에 들어가는 장소 상세 내용. 번호는 지도 핀·일정 카드와 같음 */
export function PlaceDetail({ order, name, meta, description, reason, tip, badges, facts, open, mapUrl, onReport, children, hideHeader }: PlaceDetailProps) {
  return (
    <div className="flex flex-col gap-3">
      {hideHeader ? null : (
        <>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <MapPin order={order} size="sm" className="shadow-none" />
              <span className="text-subtitle text-fg">{name}</span>
            </div>
            {meta ? <span className="text-secondary text-fg-secondary">{meta}</span> : null}
          </div>
          {description ? <p className="text-body text-fg">{description}</p> : null}
          {badges || open !== undefined ? (
            <div className="flex flex-wrap gap-2">
              {open === undefined ? null : open ? <Badge tone="success">영업 중</Badge> : <Badge tone="danger">휴무일</Badge>}
              {badges}
            </div>
          ) : null}
        </>
      )}
      {reason || tip ? (
        <div className="flex flex-col gap-1.5">
          {reason ? <p className="text-secondary text-fg-secondary">{reason}</p> : null}
          {tip ? (
            <p className="flex items-start gap-2 rounded-md bg-surface-sunken px-3 py-2 text-secondary text-fg [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-primary">
              <Lightbulb />
              <span className="min-w-0">{tip}</span>
            </p>
          ) : null}
        </div>
      ) : null}
      {facts?.length ? (
        <ul className="flex flex-col gap-2">
          {facts.map((f, i) => (
            <li key={i} className="flex items-start gap-2 text-secondary text-fg-secondary [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-tertiary">
              {f.icon}
              <span className="min-w-0">{f.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <span className="text-caption text-fg-tertiary">영업시간은 방문 전에 한 번 더 확인해 주세요.</span>
      {mapUrl || onReport ? (
        <div className="flex flex-wrap gap-2">
          {mapUrl ? (
            <Button size="sm" asChild>
              <a href={mapUrl} target="_blank" rel="noopener noreferrer">
                <Navigation />
                길찾기
              </a>
            </Button>
          ) : null}
          {onReport ? (
            <Button size="sm" variant="outline" onClick={onReport}>
              <CircleAlert />
              정보가 틀려요
            </Button>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}
