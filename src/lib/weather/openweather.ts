import 'server-only';
import { serverEnv } from '@/lib/env';
import { CONDITION_LABEL, CONDITION_RANK, type DailyWeather, type WeatherCondition } from './types';

/**
 * 해외 날씨: OpenWeather 무료 "5 day / 3 hour forecast" (/data/2.5/forecast)
 * 2026-12-07 제현 결정: 카드 등록이 필요한 One Call 3.0 대신 무료 플랜(분당 60회)만 씀 → 오늘~4일 뒤까지.
 * 키: OPENWEATHER_API_KEY (openweathermap.org 가입 → API keys)
 */
const API = 'https://api.openweathermap.org/data/2.5/forecast';

export class OpenWeatherError extends Error {}

type Slot = {
  dt: number;
  main: { temp: number; temp_min: number; temp_max: number };
  weather: Array<{ id: number; description?: string }>;
  pop?: number;
};
export type ForecastResponse = { list: Slot[]; city?: { timezone?: number } };

/** OpenWeather 날씨 코드 → 상태. https://openweathermap.org/weather-conditions */
export function owmCondition(id: number): WeatherCondition {
  if (id >= 200 && id < 300) return 'thunder';
  if (id >= 300 && id < 400) return 'rain';
  if (id === 511 || (id >= 611 && id <= 616)) return 'rain_snow';
  if (id >= 520 && id < 600) return 'shower';
  if (id >= 500 && id < 600) return 'rain';
  if (id >= 600 && id < 700) return 'snow';
  if (id >= 700 && id < 800) return 'fog';
  if (id === 800) return 'clear';
  if (id === 801 || id === 802) return 'partly_cloudy';
  return 'cloudy';
}

/** 3시간 단위 예보 → 현지 날짜별 하루 날씨. 하늘·비는 낮(09~21시) 칸을 우선 봅니다. */
export function summarizeForecast(r: ForecastResponse): DailyWeather[] {
  const offset = r.city?.timezone ?? 0;
  const byDate = new Map<string, Array<Slot & { hour: number }>>();
  for (const s of r.list ?? []) {
    const local = new Date((s.dt + offset) * 1000);
    const date = local.toISOString().slice(0, 10);
    byDate.set(date, [...(byDate.get(date) ?? []), { ...s, hour: local.getUTCHours() }]);
  }
  const out: DailyWeather[] = [];
  for (const [date, slots] of [...byDate.entries()].sort()) {
    const day = slots.filter((s) => s.hour >= 9 && s.hour <= 21);
    const pick = day.length ? day : slots;
    const condition = pick
      .map((s) => owmCondition(s.weather?.[0]?.id ?? 800))
      .reduce<WeatherCondition>((a, b) => (CONDITION_RANK[b] > CONDITION_RANK[a] ? b : a), 'clear');
    // 비가 한 칸만 잠깐이면 하루 대표로는 과하므로, 비·눈 칸이 1개뿐이고 확률 낮으면 구름으로
    const wet = pick.filter((s) => CONDITION_RANK[owmCondition(s.weather?.[0]?.id ?? 800)] >= CONDITION_RANK.shower);
    const finalCond: WeatherCondition = wet.length === 1 && (wet[0].pop ?? 0) < 0.5 && pick.length > 2 ? 'cloudy' : condition;
    const pops = slots.map((s) => s.pop).filter((p): p is number => typeof p === 'number');
    out.push({
      date,
      tempMin: Math.round(Math.min(...slots.map((s) => s.main.temp_min)) * 10) / 10,
      tempMax: Math.round(Math.max(...slots.map((s) => s.main.temp_max)) * 10) / 10,
      precipProb: pops.length ? Math.round(Math.max(...pops) * 100) : null,
      condition: finalCond,
      label: CONDITION_LABEL[finalCond],
      source: 'openweather',
    });
  }
  return out;
}

export async function openWeatherForecast(loc: { lat: number; lng: number }): Promise<DailyWeather[]> {
  const key = serverEnv().openWeatherApiKey;
  if (!key) throw new OpenWeatherError('OPENWEATHER_API_KEY가 없습니다');
  const u = new URL(API);
  u.searchParams.set('lat', String(loc.lat));
  u.searchParams.set('lon', String(loc.lng));
  u.searchParams.set('units', 'metric');
  u.searchParams.set('lang', 'kr');
  u.searchParams.set('appid', key);
  const res = await fetch(u, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(10_000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new OpenWeatherError(`OpenWeather ${res.status}: ${json?.message ?? res.statusText}`);
  return summarizeForecast(json as ForecastResponse);
}
