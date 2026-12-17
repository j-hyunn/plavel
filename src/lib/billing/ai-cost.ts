import { aiCostKrw, GEMINI_USD_PER_M, KRW_PER_USD, TERRA_USD_PER_M } from './gauge';

/**
 * AI 호출 기록 한 줄 만들기 (WBS 3.6, docs/ai-calls.md). 순수 함수만(네트워크·DB 없음).
 * 원가는 두 가지로 남깁니다.
 *  - cost_usd: 실제로 부른 모델의 단가(지금 실제로 내는 돈). 단가표에 없는 모델이면 null
 *  - cost_krw: 운영 단가(원). 대화·뼈대·일정은 개발 중(Claude)에도 gpt-6.1-terra 기준, 영상 읽기는 Gemini 기준.
 *    수정 게이지(4.9)·비용 상한(6.6)이 이 값을 씁니다.
 */

/** 1M 토큰당 달러. 실제 청구 단가(캐시 할인 전) */
export const MODEL_USD_PER_M: Record<string, { input: number; output: number }> = {
  'gpt-6.1-terra': TERRA_USD_PER_M,
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-sonnet-5': { input: 2, output: 10 },
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'gemini-3.1-flash-lite': GEMINI_USD_PER_M,
};

/** 화면·DB가 쓰는 공급자 이름. DB에는 anthropic·openai·gemini로 들어감 */
export type AiCallProvider = 'claude' | 'openai' | 'gemini';

/** 무엇 때문에 불렀는지(ai_calls.purpose). 새 기능은 여기에 더함 */
export type AiPurpose =
  | 'conditions' // 조건 이해(일정 전 대화 한 마디)
  | 'router' // 길잡이: 일정 뒤 말 하나를 가름(조건 변경·수정 범위·답, 3.10)
  | 'skeleton' // 날짜별 지역 뼈대
  | 'skeleton_edit' // 뼈대 고치기
  | 'plan' // 일정 생성
  | 'edit' // 일정 고치기(실제로 다시 짬)
  | 'edit_scope' // 고칠 범위 판단·질문 답(단계 API·영상 링크 수정. 일정 화면의 말은 router가 맡음)
  | 'user_video' // 사용자가 넣은 영상 읽기
  | 'youtube_extract' // 매일 수집 영상 읽기
  | 'youtube_instant' // 즉석 유튜브 검색으로 찾은 영상 읽기(4.6c)
  | 'preference_sync'; // 취향 정리(5.7)

export type AiCallInput = {
  provider: AiCallProvider;
  model: string;
  purpose: AiPurpose;
  userId?: string | null;
  tripId?: string | null;
  videoId?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  durationMs?: number | null;
  ok?: boolean;
  error?: string | null;
};

export type AiCallRow = {
  user_id: string | null;
  trip_id: string | null;
  video_id: string | null;
  provider: 'anthropic' | 'openai' | 'gemini';
  model: string;
  purpose: AiPurpose;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
  cost_krw: number | null;
  duration_ms: number | null;
  ok: boolean;
  error: string | null;
};

/** 단가표에서 모델 찾기. 날짜·변형 꼬리(claude-sonnet-5-5-xxx)가 붙어도 앞부분으로 찾음 */
export function modelPrice(model: string): { input: number; output: number } | null {
  if (MODEL_USD_PER_M[model]) return MODEL_USD_PER_M[model];
  const key = Object.keys(MODEL_USD_PER_M)
    .filter((k) => model.startsWith(`${k}-`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? MODEL_USD_PER_M[key] : null;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** 실제 모델 단가로 달러. 모르는 모델이면 null */
export function modelCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const p = modelPrice(model);
  if (!p) return null;
  return round6(((inputTokens || 0) * p.input + (outputTokens || 0) * p.output) / 1e6);
}

/** 운영 단가로 원화. 대화·일정 AI는 terra, 영상 읽기는 Gemini */
export function operatingCostKrw(provider: AiCallProvider, inputTokens: number, outputTokens: number): number {
  if (provider === 'gemini') {
    return round2((((inputTokens || 0) * GEMINI_USD_PER_M.input + (outputTokens || 0) * GEMINI_USD_PER_M.output) / 1e6) * KRW_PER_USD);
  }
  return aiCostKrw([{ inputTokens, outputTokens }]);
}

export function aiCallRow(x: AiCallInput): AiCallRow {
  const hasTokens = x.inputTokens != null || x.outputTokens != null;
  const input = x.inputTokens ?? 0;
  const output = x.outputTokens ?? 0;
  return {
    user_id: x.userId ?? null,
    trip_id: x.tripId ?? null,
    video_id: x.videoId ?? null,
    provider: x.provider === 'claude' ? 'anthropic' : x.provider,
    model: x.model || 'unknown',
    purpose: x.purpose,
    input_tokens: x.inputTokens ?? null,
    output_tokens: x.outputTokens ?? null,
    cost_usd: hasTokens ? modelCostUsd(x.model, input, output) : null,
    cost_krw: hasTokens ? operatingCostKrw(x.provider, input, output) : null,
    duration_ms: x.durationMs ?? null,
    ok: x.ok ?? true,
    error: x.error ? x.error.slice(0, 1000) : null,
  };
}
