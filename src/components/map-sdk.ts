/**
 * 지도 SDK 불러오기와 그리기(WBS 4.2). 국내는 카카오맵 웹 SDK, 해외는 구글 지도 JavaScript API.
 * 두 지도를 같은 모양(MapAdapter)으로 감싸서 TripMap이 공급자를 몰라도 되게 합니다.
 * 핀 모양은 React(MapPin)로 그리고, 여기서는 핀을 꽂을 빈 칸(HTMLElement)만 만들어 돌려줍니다.
 * 약관: 구글 장소는 구글 지도 위에만 그립니다(해외 = 구글, 국내 = 카카오).
 */

import { mercatorPixel, spreadPins, type Pixel } from './map-spread';
import type { PlaceCategory } from '@/lib/places/types';

export type MapProvider = 'kakao' | 'google';
export type LatLngLiteral = { lat: number; lng: number };

export type MapPoint = { id: string; order: number; location: LatLngLiteral; label: string; /** 핀 안 아이콘 */ category?: PlaceCategory };
/** estimated: 경로 API 선이 없어 두 장소를 곧게 이은 선(점선으로 그림) */
export type MapRoute = { path: LatLngLiteral[]; estimated: boolean };

export type MapAdapter = {
  /** 핀·선을 모두 지우고 새로 그립니다. 핀마다 React가 그릴 칸을 돌려줌 */
  draw(points: MapPoint[], routes: MapRoute[], onPick: (id: string) => void): Map<string, HTMLElement>;
  /** 핀·선이 다 보이게 맞춤 */
  fit(points: MapPoint[], routes: MapRoute[]): void;
  /** 고른 핀을 가운데로, 다른 핀 위로 */
  focus(id: string | null): void;
  /** 지도 칸 크기가 바뀐 뒤 다시 맞춤 */
  relayout(): void;
  destroy(): void;
};

// 두 SDK 모두 공식 타입 패키지를 따로 받지 않고 쓰는 곳만 좁게 씁니다
declare global {
  interface Window {
    kakao?: any;
    google?: any;
    __plavelGoogleMapsReady?: () => void;
  }
}

const LOAD_TIMEOUT_MS = 10_000;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`지도 스크립트를 받지 못함: ${new URL(src).host}`));
    document.head.appendChild(s);
  });
}

function withTimeout<T>(p: Promise<T>, what: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} 응답 없음`)), LOAD_TIMEOUT_MS))]);
}

let kakaoLoading: Promise<any> | null = null;
let googleLoading: Promise<any> | null = null;

/** 카카오맵 SDK(autoload=false → kakao.maps.load). 카카오 앱에 등록하지 않은 도메인(localhost 등)이면 실패 */
function loadKakao(appKey: string): Promise<any> {
  kakaoLoading ??= withTimeout(
    (async () => {
      if (!window.kakao?.maps) await loadScript(`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appKey)}&autoload=false`);
      if (!window.kakao?.maps) throw new Error('카카오 지도 SDK가 없음(도메인 등록 확인)');
      await new Promise<void>((resolve) => window.kakao.maps.load(() => resolve()));
      return window.kakao;
    })(),
    '카카오 지도',
  ).catch((e) => {
    kakaoLoading = null;
    throw e;
  });
  return kakaoLoading;
}

/** 구글 지도(동적 불러오기 + importLibrary). 한국어·한국 지역 표기 */
function loadGoogle(apiKey: string): Promise<any> {
  googleLoading ??= withTimeout(
    (async () => {
      if (!window.google?.maps?.importLibrary) {
        const ready = new Promise<void>((resolve) => (window.__plavelGoogleMapsReady = resolve));
        await loadScript(
          `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async&language=ko&region=KR&callback=__plavelGoogleMapsReady`,
        );
        await ready;
      }
      return window.google;
    })(),
    '구글 지도',
  ).catch((e) => {
    googleLoading = null;
    throw e;
  });
  return googleLoading;
}

/** 지도 위 선 색. 다크 모드도 따라가도록 그릴 때마다 토큰(--map-route)을 읽음 */
function routeColor(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--map-route').trim() || 'currentColor';
}

/** 핀을 꽂을 칸. focusable이면 키보드로도 고를 수 있게(카카오). 구글 고급 마커는 마커 자신이 버튼이 되므로 칸은 그림만 */
function pinSlot(p: MapPoint, onPick: () => void, focusable: boolean): HTMLElement {
  const el = document.createElement('div');
  el.style.cursor = 'pointer';
  if (!focusable) return el;
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  el.setAttribute('aria-label', `${p.order}번 ${p.label}`);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onPick();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPick();
    }
  });
  return el;
}

const FIT_PADDING = 56;
const Z_PIN = 10;
const Z_SELECTED = 20;

async function createKakao(el: HTMLElement, appKey: string): Promise<MapAdapter> {
  const kakao = await loadKakao(appKey);
  const { maps } = kakao;
  const ll = (p: LatLngLiteral) => new maps.LatLng(p.lat, p.lng);
  const map = new maps.Map(el, { center: new maps.LatLng(37.5665, 126.978), level: 6 });
  map.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
  let overlays: Array<{ id: string; overlay: any; position: any; content: HTMLElement }> = [];
  let lines: any[] = [];
  // 확대 수준이 바뀌면 겹친 핀을 다시 벌림
  const spread = () => {
    const proj = map.getProjection();
    const px: Pixel[] = overlays.map((o) => proj.containerPointFromCoords(o.position));
    spreadPins(px).forEach((d, i) => (overlays[i].content.style.transform = d.x || d.y ? `translate(${d.x}px, ${d.y}px)` : ''));
  };
  maps.event.addListener(map, 'idle', spread);

  return {
    draw(points, routes, onPick) {
      overlays.forEach((o) => o.overlay.setMap(null));
      lines.forEach((l) => l.setMap(null));
      const color = routeColor();
      lines = routes.map(
        (r) =>
          new maps.Polyline({
            map,
            path: r.path.map(ll),
            strokeWeight: 4,
            strokeColor: color,
            strokeOpacity: r.estimated ? 0.7 : 0.9,
            strokeStyle: r.estimated ? 'shortdash' : 'solid',
          }),
      );
      const slots = new Map<string, HTMLElement>();
      overlays = points.map((p) => {
        const content = pinSlot(p, () => onPick(p.id), true);
        slots.set(p.id, content);
        const position = ll(p.location);
        const overlay = new maps.CustomOverlay({ map, position, content, xAnchor: 0.5, yAnchor: 0.5, clickable: true, zIndex: Z_PIN });
        return { id: p.id, overlay, position, content };
      });
      spread();
      return slots;
    },
    fit(points, routes) {
      const all = [...points.map((p) => p.location), ...routes.flatMap((r) => r.path)];
      if (!all.length) return;
      if (all.length === 1) {
        map.setLevel(4);
        map.setCenter(ll(all[0]));
        return;
      }
      const bounds = new maps.LatLngBounds();
      all.forEach((p) => bounds.extend(ll(p)));
      map.setBounds(bounds, FIT_PADDING, FIT_PADDING, FIT_PADDING, FIT_PADDING);
      spread();
    },
    focus(id) {
      overlays.forEach((o) => o.overlay.setZIndex(o.id === id ? Z_SELECTED : Z_PIN));
      const hit = overlays.find((o) => o.id === id);
      if (hit) map.panTo(hit.position);
    },
    relayout() {
      map.relayout();
    },
    destroy() {
      maps.event.removeListener(map, 'idle', spread);
      overlays.forEach((o) => o.overlay.setMap(null));
      lines.forEach((l) => l.setMap(null));
      overlays = [];
      lines = [];
    },
  };
}

/** html[data-theme] 또는 기기 설정을 따라 구글 지도 밝기를 고름 */
function googleColorScheme(core: any) {
  const theme = document.documentElement.dataset.theme;
  return theme === 'dark' ? core.ColorScheme.DARK : theme === 'light' ? core.ColorScheme.LIGHT : core.ColorScheme.FOLLOW_SYSTEM;
}

async function createGoogle(el: HTMLElement, apiKey: string, mapId: string): Promise<MapAdapter> {
  const google = await loadGoogle(apiKey);
  const [{ Map: GMap, Polyline }, { AdvancedMarkerElement }, core] = await Promise.all([
    google.maps.importLibrary('maps'),
    google.maps.importLibrary('marker'),
    google.maps.importLibrary('core'),
  ]);
  const map = new GMap(el, {
    // 고급 마커는 지도 ID가 있어야 함. 없으면 구글 시험용 ID(운영은 NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID)
    mapId: mapId || 'DEMO_MAP_ID',
    center: { lat: 35.6812, lng: 139.7671 },
    zoom: 12,
    disableDefaultUI: true,
    zoomControl: true,
    clickableIcons: false,
    gestureHandling: 'greedy',
    colorScheme: googleColorScheme(core),
  });
  let markers: Array<{ id: string; marker: any; position: LatLngLiteral; content: HTMLElement }> = [];
  let lines: any[] = [];
  // 고급 마커는 아래 가운데가 좌표에 닿음 → 동그란 핀의 가운데가 닿도록 반만 내림(PIN_DROP). 겹친 핀은 거기서 더 벌림
  const PIN_DROP = 'translateY(50%)';
  const spread = () => {
    const zoom = map.getZoom();
    if (zoom == null) return;
    const px = markers.map((m) => mercatorPixel(m.position.lat, m.position.lng, zoom));
    spreadPins(px).forEach((d, i) => (markers[i].content.style.transform = d.x || d.y ? `translate(${d.x}px, ${d.y}px) ${PIN_DROP}` : PIN_DROP));
  };
  const idle = map.addListener('idle', spread);

  return {
    draw(points, routes, onPick) {
      markers.forEach((m) => (m.marker.map = null));
      lines.forEach((l) => l.setMap(null));
      const color = routeColor();
      lines = routes.map(
        (r) =>
          new Polyline({
            map,
            path: r.path,
            strokeColor: color,
            strokeWeight: 4,
            // 점선: 선 자체는 숨기고 짧은 선 무늬를 되풀이
            strokeOpacity: r.estimated ? 0 : 0.9,
            icons: r.estimated
              ? [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.8, strokeColor: color, scale: 3 }, offset: '0', repeat: '14px' }]
              : undefined,
          }),
      );
      const slots = new Map<string, HTMLElement>();
      markers = points.map((p) => {
        const content = pinSlot(p, () => onPick(p.id), false);
        content.style.transform = PIN_DROP;
        slots.set(p.id, content);
        // gmpClickable + gmp-click: 마커 자신이 키보드로 고를 수 있는 버튼이 됨(title이 읽힘)
        const marker = new AdvancedMarkerElement({ map, position: p.location, content, zIndex: Z_PIN, title: `${p.order}번 ${p.label}`, gmpClickable: true });
        marker.addEventListener('gmp-click', () => onPick(p.id));
        return { id: p.id, marker, position: p.location, content };
      });
      spread();
      return slots;
    },
    fit(points, routes) {
      const all = [...points.map((p) => p.location), ...routes.flatMap((r) => r.path)];
      if (!all.length) return;
      if (all.length === 1) {
        map.setZoom(15);
        map.setCenter(all[0]);
        return;
      }
      const bounds = new google.maps.LatLngBounds();
      all.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, FIT_PADDING);
    },
    focus(id) {
      markers.forEach((m) => (m.marker.zIndex = m.id === id ? Z_SELECTED : Z_PIN));
      const hit = markers.find((m) => m.id === id);
      if (hit) map.panTo(hit.position);
    },
    relayout() {
      // 구글 지도는 칸 크기 변화를 스스로 따라감
    },
    destroy() {
      idle.remove();
      markers.forEach((m) => (m.marker.map = null));
      lines.forEach((l) => l.setMap(null));
      markers = [];
      lines = [];
    },
  };
}

export type MapKeys = { kakaoJsKey: string; googleMapsApiKey: string; googleMapsMapId?: string };

/** 공급자에 맞는 지도를 만듭니다. 키가 없으면 null(지도만 숨김) */
export function createMapAdapter(el: HTMLElement, provider: MapProvider, keys: MapKeys): Promise<MapAdapter> | null {
  if (provider === 'kakao') return keys.kakaoJsKey ? createKakao(el, keys.kakaoJsKey) : null;
  return keys.googleMapsApiKey ? createGoogle(el, keys.googleMapsApiKey, keys.googleMapsMapId ?? '') : null;
}
