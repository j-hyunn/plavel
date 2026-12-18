'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Map as MapIcon } from 'lucide-react';
import { MapPin } from './MapPin';
import { createMapAdapter, type MapAdapter, type MapKeys, type MapPoint, type MapProvider, type MapRoute } from './map-sdk';
import { cn } from '@/lib/utils';

export type { MapKeys, MapPoint, MapProvider, MapRoute } from './map-sdk';

export type TripMapProps = {
  /** 국내 kakao, 해외 google(구글 장소는 구글 지도 위에만) */
  provider: MapProvider;
  keys: MapKeys;
  /** 지금 보는 날의 장소(번호 순). 바뀌면 핀·선을 새로 그리고 다 보이게 맞춤 */
  points: MapPoint[];
  /** 장소 사이 이동 선 */
  routes: MapRoute[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** 장소가 없을 때 지도 위에 띄울 말 */
  emptyText?: string;
  className?: string;
};

type Status = 'loading' | 'ready' | 'no-key' | 'error';

/**
 * 결과 화면 지도(WBS 4.2). 날짜 탭에 따라 그날 핀(코랄 번호)과 동선(코랄 선, 경로를 모르는 구간은 점선)을 그립니다.
 * 핀을 누르면 onSelect, 고른 핀은 블루로 커지고 가운데로 옵니다. 키가 없거나 불러오지 못하면 지도 자리에 안내만 보입니다.
 * 부모 칸의 크기를 꽉 채웁니다(absolute inset-0).
 */
export function TripMap({ provider, keys, points, routes, selectedId = null, onSelect, emptyText = '이날은 지도에 표시할 장소가 없어요', className }: TripMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<MapAdapter | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [slots, setSlots] = useState<Map<string, HTMLElement>>(new Map());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const keysKey = `${keys.kakaoJsKey}|${keys.googleMapsApiKey}|${keys.googleMapsMapId ?? ''}`;

  // 지도 만들기: 공급자·키가 바뀔 때만
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let alive = true;
    setStatus('loading');
    const made = createMapAdapter(el, provider, keys);
    if (!made) {
      setStatus('no-key');
      return;
    }
    made.then(
      (a) => {
        if (!alive) return a.destroy();
        adapterRef.current = a;
        setStatus('ready');
      },
      (e) => {
        console.warn('[TripMap]', e instanceof Error ? e.message : e);
        if (alive) setStatus('error');
      },
    );
    return () => {
      alive = false;
      adapterRef.current?.destroy();
      adapterRef.current = null;
      el.replaceChildren();
      setSlots(new Map());
    };
    // keys는 문자열(keysKey)로만 비교
  }, [provider, keysKey]);

  // 날이 바뀌면(장소·선이 바뀌면) 새로 그리고 다 보이게 맞춤
  const drawKey = JSON.stringify([points.map((p) => [p.id, p.location.lat, p.location.lng]), routes.map((r) => r.path.length)]);
  useEffect(() => {
    const a = adapterRef.current;
    if (status !== 'ready' || !a) return;
    setSlots(a.draw(points, routes, (id) => onSelectRef.current?.(id)));
    a.fit(points, routes);
    // 내용이 같으면 다시 그리지 않음(drawKey)
  }, [status, drawKey]);

  useEffect(() => {
    if (status === 'ready') adapterRef.current?.focus(selectedId);
  }, [status, selectedId, slots]);

  // 결과 화면이 밀려 나오거나 창 크기가 바뀌면 지도 크기를 다시 맞추고 그날 동선이 다 보이게
  const fitRef = useRef(() => {});
  fitRef.current = () => {
    adapterRef.current?.relayout();
    adapterRef.current?.fit(points, routes);
  };
  useEffect(() => {
    const el = boxRef.current;
    if (!el || status !== 'ready') return;
    let last = `${el.clientWidth}x${el.clientHeight}`;
    const ro = new ResizeObserver(() => {
      const now = `${el.clientWidth}x${el.clientHeight}`;
      if (now === last || !el.clientWidth || !el.clientHeight) return;
      last = now;
      fitRef.current();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [status]);

  const notice =
    status === 'no-key' ? '지도 키가 없어 지도를 보여 드릴 수 없어요' : status === 'error' ? '지도를 불러오지 못했어요' : status === 'ready' && !points.length ? emptyText : null;

  return (
    // isolate: 지도 SDK가 안쪽 층에 쓰는 z-index를 이 상자 안에 가둠(모바일에서 지도 위로 겹쳐 올라오는 결과 시트를 덮지 않게)
    <div className={cn('isolate absolute inset-0 overflow-hidden bg-surface-sunken', className)}>
      <div ref={boxRef} className="absolute inset-0" />
      {status === 'loading' || status === 'no-key' || status === 'error' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-fg-tertiary">
          <MapIcon className={cn('size-8', status === 'loading' && 'animate-pulse')} />
          {notice ? <span className="text-caption">{notice}</span> : null}
        </div>
      ) : notice ? (
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
          <span className="rounded-full bg-surface-raised px-3 py-1.5 text-caption text-fg-secondary shadow-md">{notice}</span>
        </div>
      ) : null}
      {points.map((p) => {
        const slot = slots.get(p.id);
        return slot ? createPortal(<MapPin order={p.order} category={p.category} selected={p.id === selectedId} />, slot, p.id) : null;
      })}
    </div>
  );
}
