import 'server-only';
import { cityInfo } from '@/lib/places/cities';
import type { LatLng } from '@/lib/places/types';
import { kmaForecast } from './kma';
import { openWeatherForecast } from './openweather';
import { inForecastRange } from './range';
import type { DailyWeather } from './types';

export { inForecastRange } from './range';
export type { DailyWeather } from './types';

/**
 * 여행 날짜들의 날씨 (WBS 2.8). 범위 안 날짜만 값이 있고, 범위 밖·정보 없음은 null → 화면에 날씨를 안 보임.
 * 국내: 기상청(오늘~10일 뒤), 해외: OpenWeather 무료(오늘~4일 뒤).
 * 키가 없거나 API가 실패해도 일정은 계속 만들어야 하므로 오류를 던지지 않고 모두 null.
 */
export async function getTripWeather(opts: {
  location: LatLng;
  domestic: boolean;
  /** 수집 도시 이름(중기예보 지역 코드 찾기용, 국내만) */
  city?: string | null;
  /** 현지 날짜 YYYY-MM-DD */
  dates: string[];
  now?: Date;
}): Promise<Record<string, DailyWeather | null>> {
  const now = opts.now ?? new Date();
  const result: Record<string, DailyWeather | null> = Object.fromEntries(opts.dates.map((d) => [d, null]));
  const wanted = opts.dates.filter((d) => inForecastRange(d, opts.domestic, now));
  if (!wanted.length) return result;
  try {
    const info = cityInfo(opts.city);
    const days = opts.domestic
      ? await kmaForecast(opts.location, { landRegId: info?.kmaMidLandRegId, taRegId: info?.kmaMidTaRegId }, now)
      : await openWeatherForecast(opts.location);
    for (const d of days) if (wanted.includes(d.date)) result[d.date] = d;
  } catch (e) {
    console.warn('[weather] 실패', String(e));
  }
  return result;
}
