import { FORECAST_DAYS } from './types';

/**
 * 이 날짜(현지 YYYY-MM-DD)가 예보 범위 안인지. 오늘 = 0일째.
 * 국내 기상청: 0~10일째(중기예보 10일), 해외 OpenWeather 무료: 0~4일째(5일 예보).
 * 날짜 차이는 한국 시간 오늘 기준으로 셉니다(해외와 시차 하루 이내는 무시).
 */
export function inForecastRange(date: string, domestic: boolean, now = new Date()) {
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  const diff = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const last = domestic ? FORECAST_DAYS.domestic : FORECAST_DAYS.overseas - 1;
  return diff >= 0 && diff <= last;
}
