import type { TripSummary } from '@/lib/types';

/** 내 여행 카드 글자(5.1). 화면·앱이 같이 쓰는 순수 함수 */

const md = (d: string) => ({ m: Number(d.slice(5, 7)), d: Number(d.slice(8, 10)) });

/** 예: "12월 20일–23일 · 3박 4일", "12월 30일–1월 2일 · 3박 4일", "1월 9일 · 당일". 날짜가 없으면 "날짜 미정" */
export function tripDates(start: string | null, end: string | null): string {
  if (!start) return '날짜 미정';
  const a = md(start);
  const last = end ?? start;
  const b = md(last);
  const days = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
  const range = days <= 1 ? `${a.m}월 ${a.d}일` : `${a.m}월 ${a.d}일–${a.m === b.m ? '' : `${b.m}월 `}${b.d}일`;
  return `${range} · ${days <= 1 ? '당일' : `${days - 1}박 ${days}일`}`;
}

/** 예: "2명 · 장소 9곳" */
export function tripMeta(t: Pick<TripSummary, 'travelers' | 'places'>): string {
  return [t.travelers ? `${t.travelers}명` : null, t.places ? `장소 ${t.places}곳` : null].filter(Boolean).join(' · ');
}

/** 여행이 끝난 날이 오늘(YYYY-MM-DD)보다 앞이면 다녀온 여행 */
export function isPastTrip(t: Pick<TripSummary, 'startDate' | 'endDate'>, today: string): boolean {
  const last = t.endDate ?? t.startDate;
  return Boolean(last && last < today);
}
