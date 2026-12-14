/**
 * 수정 게이지 (WBS 4.9, docs/service/product/pricing.md "수정 게이지"). 순수 함수만(브라우저에서도 씀).
 * 수정은 횟수가 아니라 실제로 쓴 원가만큼 줄어듭니다. 원가는 개발 중(Claude)에도 운영 단가(gpt-6.1-terra)로 셉니다.
 *  - 실패했거나 바뀐 것이 없으면 줄이지 않음
 *  - "다른 곳으로 바꾸기"·일정에 대한 질문은 쓰지 않음
 *  - 게이지가 조금이라도 남아 있으면 요청을 받고, 상한을 넘겨도 끝까지 처리(넘침 허용)
 *  - 여러 날을 한 번에 바꾸면 실행 전에 대략 얼마나 쓸지 보여 주고 확인
 * 게이지가 0이 돼도 아직 막지 않습니다(결제 6.x에서 막고 상품 올리기로 연결).
 */

export const KRW_PER_USD = 1320;
/** gpt-6.1-terra 1M 토큰당 달러(docs/service/dev/tokens.md) */
export const TERRA_USD_PER_M = { input: 1, output: 5 };
/** 구글 Text Search Enterprise 1회(1천 건당 $35) */
export const GOOGLE_SEARCH_KRW = (35 / 1000) * KRW_PER_USD;
/** 구글 Compute Routes Essentials 1회(1천 건당 $5). 국내 경로는 카카오(무료) */
export const GOOGLE_ROUTE_KRW = (5 / 1000) * KRW_PER_USD;
/** Gemini 3.1 Flash-Lite 1M 토큰당 달러(영상 읽기, docs/service/dev/costs.md) */
export const GEMINI_USD_PER_M = { input: 0.25, output: 1.5 };

export type GaugeProduct = 'free' | 'basic' | 'standard' | 'premium';

/** 상품별 게이지 상한(원) 국내 / 해외 */
export const GAUGE_LIMITS: Record<GaugeProduct, { domestic: number; overseas: number }> = {
  free: { domestic: 120, overseas: 180 },
  basic: { domestic: 450, overseas: 700 },
  standard: { domestic: 1150, overseas: 1800 },
  premium: { domestic: 2300, overseas: 3500 },
};

/** 남은 비율이 이 아래로 내려가면 알림 */
export const GAUGE_WARN_RATIO = 0.2;
/** 이 날 수 이상을 한 번에 고치면 실행 전에 확인 */
export const CONFIRM_DAYS = 2;

export type Gauge = { used: number; limit: number };

export function gaugeLimit(product: GaugeProduct, domestic: boolean): number {
  const l = GAUGE_LIMITS[product];
  return domestic ? l.domestic : l.overseas;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** AI 토큰 원가(원). 실제로 부른 모델과 상관없이 운영 단가로 */
export function aiCostKrw(usage: Array<{ inputTokens: number; outputTokens: number }>): number {
  const usd = usage.reduce((s, u) => s + ((u.inputTokens || 0) * TERRA_USD_PER_M.input + (u.outputTokens || 0) * TERRA_USD_PER_M.output) / 1e6, 0);
  return round1(usd * KRW_PER_USD);
}

/** 사용자가 넣은 영상 읽기 원가(원): Gemini 토큰 + 해외 장소 찾기 구글 검색(Enterprise). 이미 읽은 영상은 Gemini 0 */
export function videoCostKrw(v: { geminiInputTokens: number; geminiOutputTokens: number; googleSearches: number }): number {
  const gemini = ((v.geminiInputTokens || 0) * GEMINI_USD_PER_M.input + (v.geminiOutputTokens || 0) * GEMINI_USD_PER_M.output) / 1e6;
  return round1(gemini * KRW_PER_USD + (v.googleSearches || 0) * GOOGLE_SEARCH_KRW);
}

/** 수정 1번의 원가(원): AI 토큰 + 해외 구글 장소 검색·경로 + 넣은 영상 읽기. 카카오·TourAPI는 무료 */
export function editCostKrw(x: {
  usage: Array<{ inputTokens: number; outputTokens: number }>;
  googleSearches: number;
  routes: number;
  domestic: boolean;
  video?: { geminiInputTokens: number; geminiOutputTokens: number; googleSearches: number } | null;
}): number {
  const google = (x.googleSearches || 0) * GOOGLE_SEARCH_KRW + (x.domestic ? 0 : (x.routes || 0) * GOOGLE_ROUTE_KRW);
  return round1(aiCostKrw(x.usage) + google + (x.video ? videoCostKrw(x.video) : 0));
}

/**
 * 고치기 전에 보여 줄 대략 원가(원). check:plan 실측(2026-12-11)의 위쪽 값에 맞춤.
 *  - 국내: AI만(범위 + 고칠 날 다시 짜기). 하루 약 13원, 이틀 약 22원 → 10 + 12×날
 *  - 해외: + 구글 검색 1회(46원, GOOGLE_EDIT_SEARCHES) + 날마다 경로 몇 번. 하루 54~89원, 사흘 약 54원 → 56 + 32×날
 */
export function estimateEditKrw(days: number, domestic: boolean): number {
  const n = Math.max(1, days);
  return domestic ? 10 + 12 * n : 56 + 32 * n;
}

/** 원가를 게이지 비율(%)로. 0보다 크면 최소 1% */
export function gaugePercent(krw: number, limit: number): number {
  if (!(limit > 0) || !(krw > 0)) return 0;
  return Math.max(1, Math.round((krw / limit) * 100));
}

export function gaugeRemaining(g: Gauge): number {
  return Math.max(0, g.limit - g.used);
}

/** 이번 차감으로 처음 경고선(20%) 아래로 내려갔는지 */
export function crossedWarning(before: Gauge, after: Gauge): boolean {
  if (!(after.limit > 0)) return false;
  const line = after.limit * GAUGE_WARN_RATIO;
  return gaugeRemaining(before) >= line && gaugeRemaining(after) < line;
}
