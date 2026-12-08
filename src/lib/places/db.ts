import type { OpeningHours, Place, PlaceCategory, PlaceProvider } from './types';
import { PLACE_CATEGORIES } from './types';

/** DB places 표 한 줄 */
export type PlaceRow = {
  id?: string;
  provider: PlaceProvider;
  provider_place_id: string;
  name: string;
  name_local: string | null;
  category: string | null;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  url: string | null;
  opening_hours: OpeningHours | null;
  extra: Record<string, unknown>;
  hidden?: boolean;
  fetched_at?: string;
  hours_checked_at?: string | null;
};

/**
 * 공통 장소 → DB 줄.
 * 구글 장소는 약관상 장소 ID와 좌표(30일)만 저장합니다. 이름은 구글 것이 아니라 우리(영상)에서 온 이름을 넘겨받아 씁니다.
 */
export function toPlaceRow(p: Place, opts: { ownName?: { name: string; nameLocal?: string | null } } = {}): PlaceRow {
  if (p.provider === 'google') {
    return {
      provider: 'google',
      provider_place_id: p.providerPlaceId,
      name: opts.ownName?.name ?? p.name,
      name_local: opts.ownName?.nameLocal ?? null,
      category: p.category,
      address: null,
      city: p.city ?? null,
      lat: p.location.lat,
      lng: p.location.lng,
      phone: null,
      url: `https://www.google.com/maps/place/?q=place_id:${p.providerPlaceId}`,
      opening_hours: null,
      extra: {},
      fetched_at: new Date().toISOString(),
    };
  }
  return {
    provider: p.provider,
    provider_place_id: p.providerPlaceId,
    name: p.name,
    name_local: p.nameLocal ?? null,
    category: p.category,
    address: p.address ?? null,
    city: p.city ?? null,
    lat: p.location.lat,
    lng: p.location.lng,
    phone: p.phone ?? null,
    url: p.url ?? null,
    opening_hours: p.openingHours ?? null,
    extra: p.categoryDetail ? { category_detail: p.categoryDetail } : {},
    fetched_at: new Date().toISOString(),
  };
}

/** DB 줄 → 공통 장소. 좌표가 비었으면(구글 30일 지남) null → 다시 받아야 함 */
export function fromPlaceRow(r: PlaceRow, isDomestic = r.provider !== 'google'): Place | null {
  if (r.lat == null || r.lng == null) return null;
  const category = (PLACE_CATEGORIES as readonly string[]).includes(r.category ?? '') ? (r.category as PlaceCategory) : '기타';
  return {
    provider: r.provider,
    providerPlaceId: r.provider_place_id,
    name: r.name,
    nameLocal: r.name_local,
    category,
    categoryDetail: (r.extra?.category_detail as string | undefined) ?? null,
    address: r.address,
    location: { lat: r.lat, lng: r.lng },
    phone: r.phone,
    url: r.url,
    openingHours: r.opening_hours,
    isDomestic,
    city: r.city,
  };
}
