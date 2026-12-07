/** 날씨 공통 형식 (WBS 2.8). 국내 기상청·해외 OpenWeather를 하루 단위 같은 모양으로 맞춥니다. */
export type WeatherCondition = 'clear' | 'partly_cloudy' | 'cloudy' | 'rain' | 'snow' | 'rain_snow' | 'shower' | 'thunder' | 'fog';

export type DailyWeather = {
  /** 현지 날짜 YYYY-MM-DD */
  date: string;
  tempMin: number | null;
  tempMax: number | null;
  /** 강수 확률(%) */
  precipProb: number | null;
  condition: WeatherCondition;
  /** 화면용 한국어. 예: "구름많음", "비" */
  label: string;
  source: 'kma' | 'openweather';
};

export const CONDITION_LABEL: Record<WeatherCondition, string> = {
  clear: '맑음',
  partly_cloudy: '구름많음',
  cloudy: '흐림',
  rain: '비',
  snow: '눈',
  rain_snow: '비 또는 눈',
  shower: '소나기',
  thunder: '뇌우',
  fog: '안개',
};

/** 비·눈 쪽이 더 "나쁜" 날씨. 하루를 대표할 때 나쁜 쪽을 고릅니다. */
export const CONDITION_RANK: Record<WeatherCondition, number> = {
  clear: 0,
  partly_cloudy: 1,
  cloudy: 2,
  fog: 3,
  shower: 4,
  rain: 5,
  rain_snow: 6,
  snow: 6,
  thunder: 7,
};

/** 예보 범위(결정 3, 2026-12-07 변경): 국내 기상청 10일, 해외 OpenWeather 무료 5일. 오늘 = 0 */
export const FORECAST_DAYS = { domestic: 10, overseas: 5 } as const;
