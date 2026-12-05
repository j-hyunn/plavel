import { Platform, type ViewStyle } from 'react-native';

/** 4pt 간격 단위 */
export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

/** 화면 좌우 여백 */
export const screenPadding = spacing[5];

/** 많이 둥글게: 버튼·칩은 알약형, 카드·시트는 20 */
export const radius = {
  sm: 8, // 작은 배지, 썸네일
  md: 12, // 장소 썸네일, 카드 안 작은 요소
  lg: 16, // 여러 줄 입력창, 이미지
  xl: 20, // 카드, 바텀시트 윗모서리, 모달
  full: 999, // 버튼, 칩, 채팅 입력창, 말풍선
} as const;

/** 최소 터치 영역 */
export const hitSize = 44;

export type ElevationLevel = 'none' | 'sm' | 'md' | 'lg';

function shadow(y: number, blur: number, opacity: number, androidElevation: number, color: string): ViewStyle {
  return (
    Platform.select<ViewStyle>({
      ios: { shadowColor: color, shadowOffset: { width: 0, height: y }, shadowOpacity: opacity, shadowRadius: blur / 2 },
      android: { elevation: androidElevation, shadowColor: color },
      default: { boxShadow: `0px ${y}px ${blur}px rgba(11,31,77,${opacity})` } as ViewStyle,
    }) ?? {}
  );
}

/**
 * 부드러운 그림자 (연하고 넓게).
 * 다크 모드에서는 그림자를 쓰지 않고 surfaceRaised 배경으로 구분합니다.
 */
export function elevation(level: ElevationLevel, dark: boolean, color = '#0B1F4D'): ViewStyle {
  if (dark || level === 'none') return {};
  switch (level) {
    case 'sm':
      return shadow(2, 8, 0.06, 2, color); // 목록 카드
    case 'md':
      return shadow(6, 20, 0.08, 6, color); // 지도 위 카드, 떠 있는 버튼
    case 'lg':
      return shadow(12, 32, 0.12, 12, color); // 바텀시트, 모달
  }
}

/** 움직임 길이(ms) */
export const motion = {
  fast: 150,
  normal: 250,
  slow: 400,
} as const;
