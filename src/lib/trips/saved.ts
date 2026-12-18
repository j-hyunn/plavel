import { hoursFor, readPlan, toMin, withoutRoutePaths, type PlanAnchor, type PlanItem, type TripPlan } from '@/lib/agent/plan';
import type { Place, Weekday } from '@/lib/places/types';
import type { DailyWeather } from '@/lib/weather/types';
import type { SavedChatMessage, TripState } from '@/lib/types';

/**
 * 일정 저장과 다시 열기(WBS 5.1)의 순수 함수. 규칙은 docs/plan.md "일정 저장과 다시 열기".
 * 구글 장소는 약관상 장소 ID와 좌표(30일)만 저장합니다. 이름·주소·평점·영업시간·가격대는 저장 전에 빼고,
 * 다시 열 때 구글에서 새로 받아 채웁니다(withFreshPlaces). 카카오·TourAPI 장소는 그대로 둡니다.
 */

export const MAX_CHAT = 200;
/** 다시 열 때 구글에서 못 받은 장소의 이름 자리 */
export const UNKNOWN_PLACE_NAME = '정보를 불러오지 못한 곳';
const MAX_TEXT = 2000;

/** 구글 장소에서 저장해도 되는 것만 남김: 장소 ID·좌표와 우리 분류 */
export function stripGooglePlace(p: Place): Place {
  if (p.provider !== 'google') return p;
  return {
    provider: 'google',
    providerPlaceId: p.providerPlaceId,
    name: '',
    nameLocal: null,
    category: p.category,
    location: { lat: p.location.lat, lng: p.location.lng },
    url: `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(p.providerPlaceId)}`,
    isDomestic: p.isDomestic,
    city: p.city ?? null,
  };
}

/** 해외 공항 이름은 구글 검색 결과라 저장하지 않고 우리 말로 바꿈 */
function savedAnchorName(kind: PlanAnchor['kind'], name: string, domestic: boolean): string {
  if (domestic || kind === 'lodging') return name;
  return kind === 'arrive' ? '도착 공항' : '떠나는 공항';
}

/**
 * 저장할 일정. 경로 선(withoutRoutePaths)과 구글 장소 내용을 빼고, 검증 결과의 장소 이름 목록은 비웁니다
 * (만든 때의 알림이라 다시 열 땐 필요 없음). 예약 링크는 다시 열 때 서버가 새로 만듭니다.
 */
export function toSavedPlan(plan: TripPlan, domestic: boolean): TripPlan {
  const p = withoutRoutePaths(plan);
  const anchor = (a: PlanAnchor | null | undefined): PlanAnchor | null => (a ? { ...a, name: savedAnchorName(a.kind, a.name, domestic) } : null);
  return {
    ...p,
    days: p.days.map((d) => ({
      ...d,
      items: d.items.map((it) => ({ ...it, place: stripGooglePlace(it.place), ...(it.place.provider === 'google' ? { hours: 'unknown' as const } : {}) })),
      fromAnchor: d.fromAnchor ? { ...d.fromAnchor, name: savedAnchorName(d.fromAnchor.kind, d.fromAnchor.name, domestic), leg: { ...d.fromAnchor.leg, path: null } } : d.fromAnchor,
      toAnchor: d.toAnchor ? { ...d.toAnchor, name: savedAnchorName(d.toAnchor.kind, d.toAnchor.name, domestic), leg: { ...d.toAnchor.leg, path: null } } : d.toAnchor,
    })),
    anchors: p.anchors ? { arrive: anchor(p.anchors.arrive), depart: anchor(p.anchors.depart), lodging: anchor(p.anchors.lodging) } : undefined,
    checks: { ...p.checks, removed: [], trimmed: [], filled: [], swapped: [], replaced: [], moved: [] },
    booking: undefined,
  };
}

/**
 * 화면이 보낸 일정을 저장할 모양으로 읽음. readPlan이 모양을 맞추고(지어낸 장소·이상한 값은 버림),
 * readPlan이 버리는 날씨는 날짜 칸만 골라 이어 붙입니다.
 */
export function readPlanToSave(raw: unknown, domestic: boolean): TripPlan | null {
  const plan = readPlan(raw);
  if (!plan) return null;
  const weather = readWeather((raw as { weather?: unknown } | null)?.weather);
  return toSavedPlan({ ...plan, ...(weather ? { weather } : {}) }, domestic);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function readWeather(v: unknown): Record<string, DailyWeather> | null {
  if (!v || typeof v !== 'object') return null;
  const out: Record<string, DailyWeather> = {};
  for (const [k, w] of Object.entries(v as Record<string, unknown>).slice(0, 20)) {
    if (DATE.test(k) && w && typeof w === 'object' && (w as DailyWeather).date === k) out[k] = w as DailyWeather;
  }
  return Object.keys(out).length ? out : null;
}

/** 저장할 대화 상태: 일정·여행 ID·게이지는 따로 두므로 뺌 */
export function toSavedState(s: TripState): Omit<TripState, 'plan' | 'tripId' | 'gauge'> {
  const { plan: _plan, tripId: _tripId, gauge: _gauge, ...rest } = s;
  return rest;
}

/** 저장할(또는 저장된) 대화 글을 모양에 맞춤. 뒤에서부터 MAX_CHAT개 */
export function readSavedChat(v: unknown): SavedChatMessage[] {
  if (!Array.isArray(v)) return [];
  const out: SavedChatMessage[] = [];
  for (const m of v.slice(-MAX_CHAT)) {
    if (!m || typeof m !== 'object' || typeof m.text !== 'string') continue;
    const text = m.text.slice(0, MAX_TEXT);
    if (m.role === 'user') {
      if (text.trim()) out.push({ role: 'user', text });
    } else if (m.role === 'ai') {
      const changed = Array.isArray(m.changed) ? m.changed.filter((n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 30).slice(0, 15) : [];
      out.push({ role: 'ai', text, ...(m.plan === true ? { plan: true } : {}), ...(changed.length ? { changed } : {}) });
    }
  }
  return out;
}

/** 아직 내용을 못 받은 구글 장소 ID(이름이 비었거나 지난번에 못 받은 곳, 중복 없이). 화면이 일정 카드를 열기 전에 받음 */
export function placesToFetch(plan: TripPlan): string[] {
  return [...new Set(plan.days.flatMap((d) => d.items.filter((it) => it.place.provider === 'google' && (!it.place.name || it.place.name === UNKNOWN_PLACE_NAME)).map((it) => it.place.providerPlaceId)))];
}

/** 다시 열 때 새로 받아야 하는 구글 장소 ID(중복 없이) */
export function googlePlaceIds(plan: TripPlan): string[] {
  return [...new Set(plan.days.flatMap((d) => d.items.filter((it) => it.place.provider === 'google').map((it) => it.place.providerPlaceId)))];
}

/**
 * 새로 받은 구글 장소를 저장된 일정에 채우고 영업 여부를 다시 확인합니다.
 * 저장된 좌표·우리 분류·도시는 그대로 두고, 못 받은 곳은 이름 자리에 UNKNOWN_PLACE_NAME을 넣습니다(영업시간은 "방문 전 확인").
 */
export function withFreshPlaces(plan: TripPlan, fresh: Map<string, Place>): TripPlan {
  return {
    ...plan,
    days: plan.days.map((d) => {
      const weekday = new Date(`${d.date}T00:00:00Z`).getUTCDay() as Weekday;
      return {
        ...d,
        items: d.items.map((it): PlanItem => {
          if (it.place.provider !== 'google') return it;
          const f = fresh.get(it.place.providerPlaceId);
          if (!f) return it.place.name ? it : { ...it, place: { ...it.place, name: UNKNOWN_PLACE_NAME } };
          const place: Place = { ...f, category: it.place.category, city: it.place.city ?? f.city, location: it.place.location, isDomestic: it.place.isDomestic };
          return { ...it, place, hours: hoursFor(place, weekday, toMin(it.start), toMin(it.end)), hoursChecked: true };
        }),
      };
    }),
  };
}

/** 목록 카드에 쓸 장소 수 */
export function placeCount(plan: unknown): number {
  const days = (plan as TripPlan | null)?.days;
  return Array.isArray(days) ? days.reduce((n, d) => n + (Array.isArray(d?.items) ? d.items.length : 0), 0) : 0;
}
