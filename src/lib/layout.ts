/**
 * 데스크톱 배치 기준(Tailwind lg·max-lg와 같은 값, src/styles/tailwind.css).
 * 폭 800px 이상 + 높이 480px 이상: 펼친 폴더블(갤럭시 Z 폴드8·아이폰 듀오)은 데스크톱, 접은 화면·가로로 눕힌 폰은 모바일.
 */
export const DESKTOP_QUERY = '(min-width: 50rem) and (min-height: 30rem)';

/** 지금 데스크톱 배치인지(브라우저에서만) */
export const isDesktop = () => typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches;
