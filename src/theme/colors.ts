import { palette as p } from './palette';

/**
 * 역할(semantic) 색 토큰. 라이트·다크 모두 같은 키를 가집니다.
 * 기기 설정(useColorScheme)에 따라 lightColors / darkColors 중 하나를 씁니다.
 */
export const lightColors = {
  // 배경
  bg: p.gray[50], // 화면 바탕
  surface: p.gray[0], // 카드, 바텀시트
  surfaceRaised: p.gray[0], // 떠 있는 카드 (그림자로 구분)
  surfaceSunken: p.gray[100], // 입력창 바탕, 눌린 영역
  overlay: 'rgba(14,16,20,0.48)', // 모달 뒤 딤

  // 글자
  textPrimary: p.gray[900],
  textSecondary: p.gray[600],
  textTertiary: p.gray[550],
  textPlaceholder: p.gray[500], // 힌트 전용 (3.9:1)
  textDisabled: p.gray[300],
  textOnPrimary: '#FFFFFF',
  textOnAccent: '#FFFFFF',
  textLink: p.blue[600],

  // 선
  borderSubtle: p.gray[200],
  borderDefault: p.gray[300],
  borderFocus: p.blue[500],

  // 브랜드
  primary: p.blue[500],
  primaryPressed: p.blue[600],
  primarySoft: p.blue[50], // 선택된 칩 바탕 등
  primarySoftText: p.blue[700],

  accent: p.coral[500],
  accentStrong: p.coral[600], // 흰 글자를 올릴 때
  accentSoft: p.coral[50],
  accentSoftText: p.coral[700],

  // 상태
  success: p.green[500],
  successSoft: p.green[50],
  warning: p.amber[500],
  warningSoft: p.amber[50],
  danger: p.red[500],
  dangerSoft: p.red[50],
  successText: p.green[700],
  warningText: p.amber[700],
  dangerText: p.red[500],

  // 채팅
  chatUserBubble: p.blue[500],
  chatUserText: '#FFFFFF',
  chatAiText: p.gray[900],

  // 지도
  mapPin: p.coral[600], // 흰 번호는 굵게 13px 이상 (3.3:1, 그래픽 요소)
  mapPinText: '#FFFFFF',
  mapPinSelected: p.blue[500],
  mapRoute: p.coral[500],

  // 그림자 색 (블루 기운이 도는 어두운 색)
  shadow: '#0B1F4D',
};

export type ColorTokens = { [K in keyof typeof lightColors]: string };

export const darkColors: ColorTokens = {
  bg: p.gray[950],
  surface: p.gray[900],
  surfaceRaised: p.gray[850], // 다크에선 그림자 대신 한 단계 밝은 배경
  surfaceSunken: '#0A0B0E',
  overlay: 'rgba(0,0,0,0.6)',

  textPrimary: '#F3F5F8',
  textSecondary: p.gray[400],
  textTertiary: p.gray[450],
  textPlaceholder: p.gray[500],
  textDisabled: p.gray[700],
  textOnPrimary: '#FFFFFF',
  textOnAccent: '#FFFFFF',
  textLink: p.blue[300],

  borderSubtle: p.gray[800],
  borderDefault: p.gray[700],
  borderFocus: p.blue[400],

  primary: p.blue[500],
  primaryPressed: p.blue[400],
  primarySoft: 'rgba(26,92,255,0.18)',
  primarySoftText: p.blue[300],

  accent: p.coral[400],
  accentStrong: p.coral[600],
  accentSoft: 'rgba(255,122,89,0.16)',
  accentSoftText: p.coral[300],

  success: p.green[400],
  successSoft: 'rgba(18,183,106,0.16)',
  warning: p.amber[400],
  warningSoft: 'rgba(245,165,36,0.16)',
  danger: p.red[400],
  dangerSoft: 'rgba(217,38,56,0.18)',
  successText: p.green[400],
  warningText: p.amber[400],
  dangerText: p.red[400],

  chatUserBubble: p.blue[500],
  chatUserText: '#FFFFFF',
  chatAiText: '#F3F5F8',

  mapPin: p.coral[600],
  mapPinText: '#FFFFFF',
  mapPinSelected: p.blue[400],
  mapRoute: p.coral[400],

  shadow: '#000000',
};
