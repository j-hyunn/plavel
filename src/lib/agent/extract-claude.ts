import 'server-only';
import type { TripConditions } from './conditions';
import { buildPrompt, EXTRACT_SCHEMA, type ExtractInput, type ExtractResult } from './extract';
import { claudeJson } from './llm';

export { fillNulls } from './llm';

/**
 * 조건 이해를 Claude로 (개발용). 스키마·프롬프트는 OpenAI와 같고(extract.ts), 호출은 공통 llm.ts.
 * Claude 구조화 출력은 이 스키마를 받지 않아(null 허용 칸 33개: union 16·optional 24 한도, 나눠도 "too complex")
 * 스키마를 프롬프트에 넣어 JSON만 받고, 읽은 뒤 빈칸을 null로 채웁니다.
 */
export async function extractWithClaude(
  input: ExtractInput,
  opts: { apiKey?: string; model: string; timeoutMs?: number },
): Promise<ExtractResult> {
  const { system, user } = buildPrompt(input);
  const { data, usage } = await claudeJson<Partial<TripConditions>>(
    { name: 'trip_conditions', system, user, schema: EXTRACT_SCHEMA, timeoutMs: opts.timeoutMs },
    opts,
  );
  return { patch: data, usage };
}
