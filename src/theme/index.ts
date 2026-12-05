import { useColorScheme, type ViewStyle } from 'react-native';
import { darkColors, lightColors, type ColorTokens } from './colors';
import { elevation, hitSize, motion, radius, screenPadding, spacing, type ElevationLevel } from './layout';
import { fontFamily, typography } from './typography';

export * from './palette';
export * from './colors';
export * from './typography';
export * from './layout';

export type Theme = {
  dark: boolean;
  colors: ColorTokens;
  typography: typeof typography;
  fontFamily: typeof fontFamily;
  spacing: typeof spacing;
  radius: typeof radius;
  screenPadding: number;
  hitSize: number;
  motion: typeof motion;
  elevation: (level: ElevationLevel) => ViewStyle;
};

export function makeTheme(dark: boolean): Theme {
  const colors = dark ? darkColors : lightColors;
  return {
    dark,
    colors,
    typography,
    fontFamily,
    spacing,
    radius,
    screenPadding,
    hitSize,
    motion,
    elevation: (level) => elevation(level, dark, colors.shadow),
  };
}

/** 기기 설정(라이트/다크)에 맞는 테마 */
export function useTheme(): Theme {
  return makeTheme(useColorScheme() === 'dark');
}
