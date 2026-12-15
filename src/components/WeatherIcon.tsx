import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun, type LucideProps } from 'lucide-react';
import type { WeatherCondition } from '@/lib/weather/types';

const ICONS = {
  clear: Sun,
  partly_cloudy: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  shower: CloudDrizzle,
  rain: CloudRain,
  rain_snow: CloudSnow,
  snow: CloudSnow,
  thunder: CloudLightning,
} as const satisfies Record<WeatherCondition, unknown>;

export type WeatherIconProps = LucideProps & {
  condition: WeatherCondition;
  /** 읽어 줄 말(예: "비"). 없으면 장식으로 보고 숨깁니다 */
  label?: string;
};

/** 하루 날씨 아이콘(날짜 탭·일정 머리). 색은 둘러싼 글자색을 따릅니다. */
export function WeatherIcon({ condition, label, ...props }: WeatherIconProps) {
  const Icon = ICONS[condition];
  return <Icon role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} {...props} />;
}
