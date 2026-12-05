/**
 * 글꼴: Pretendard (expo-font 로 Pretendard-Regular/Medium/SemiBold/Bold 로드).
 * 본문 16 기준, 여유 있는 밀도. 한글 가독성을 위해 자간을 살짝 좁힙니다.
 */
export const fontFamily = {
  regular: 'Pretendard-Regular',
  medium: 'Pretendard-Medium',
  semibold: 'Pretendard-SemiBold',
  bold: 'Pretendard-Bold',
} as const;

export const typography = {
  largeTitle: { fontFamily: fontFamily.bold, fontSize: 28, lineHeight: 36, letterSpacing: -0.6 },
  title: { fontFamily: fontFamily.bold, fontSize: 20, lineHeight: 28, letterSpacing: -0.4 },
  subtitle: { fontFamily: fontFamily.semibold, fontSize: 18, lineHeight: 26, letterSpacing: -0.3 },
  body: { fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 24, letterSpacing: -0.2 },
  bodyStrong: { fontFamily: fontFamily.semibold, fontSize: 16, lineHeight: 24, letterSpacing: -0.2 },
  label: { fontFamily: fontFamily.medium, fontSize: 14, lineHeight: 20, letterSpacing: -0.1 },
  secondary: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20, letterSpacing: -0.1 },
  caption: { fontFamily: fontFamily.medium, fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  /** 예산표 숫자 등: 고정폭 숫자 */
  numeric: {
    fontFamily: fontFamily.semibold,
    fontSize: 16,
    lineHeight: 24,
    fontVariant: ['tabular-nums'] as Array<'tabular-nums'>,
  },
} as const;

export type TypographyToken = keyof typeof typography;
