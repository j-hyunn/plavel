import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { TripConditions } from './conditions';
import { buildPrompt, EXTRACT_SCHEMA, ExtractError, type ExtractInput, type ExtractResult } from './extract';

/**
 * 조건 이해를 Claude로 (개발용). 스키마·프롬프트는 OpenAI와 같고(extract.ts), 호출만 다릅니다.
 * Messages API, 스키마는 프롬프트로(아래 OUTPUT_RULE). 거절되면 서버가 다른 모델로 다시 돌립니다(fallbacks: default).
 */

type Schema = { [key: string]: unknown };

/** Claude가 비운 칸(원래 null 허용)을 null로 채워 OpenAI와 같은 모양으로 맞춥니다. */
export function fillNulls(schema: Schema, value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !schema.properties) return value;
  const props = schema.properties as Record<string, Schema>;
  const out: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const [k, sub] of Object.entries(props)) out[k] = out[k] === undefined ? null : fillNulls(sub, out[k]);
  return out;
}

/**
 * Claude 구조화 출력은 이 스키마를 받지 않습니다(null 허용 칸 33개: union 16·optional 24 한도, 나눠도 "too complex").
 * 그래서 스키마를 프롬프트에 넣어 JSON만 받고, 읽은 뒤 빈칸을 null로 채웁니다. 개발용이라 이걸로 충분합니다.
 */
const OUTPUT_RULE = `\n\n출력: 아래 JSON 스키마에 맞는 JSON 객체 하나만 써. 설명·코드 블록 없이. 모르는 칸은 null(목록은 []).\n${JSON.stringify(EXTRACT_SCHEMA)}`;

/** 답에서 JSON 객체 부분만 꺼냅니다(혹시 코드 블록으로 감싸 와도). */
function parseJsonObject(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object');
  return JSON.parse(text.slice(start, end + 1));
}

/** Claude로 사용자 말 하나에서 조건을 뽑습니다(새로 말한 값만). apiKey가 비면 SDK가 `ant auth login` 프로필을 찾습니다. */
export async function extractWithClaude(
  input: ExtractInput,
  opts: { apiKey?: string; model: string; timeoutMs?: number },
): Promise<ExtractResult> {
  const client = new Anthropic({ ...(opts.apiKey ? { apiKey: opts.apiKey } : {}), timeout: opts.timeoutMs ?? 30_000, maxRetries: 1 });
  const { system, user } = buildPrompt(input);
  const started = Date.now();

  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client.beta.messages.create({
      model: opts.model,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: system + OUTPUT_RULE,
      messages: [{ role: 'user', content: user }],
      // 값만 뽑는 일이라 깊게 생각할 필요가 없음(대화 응답 속도 우선)
      output_config: { effort: 'low' },
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ExtractError('Claude: 인증 실패(ANTHROPIC_API_KEY 확인)');
    if (e instanceof Anthropic.RateLimitError) throw new ExtractError('Claude: 요청 한도 초과');
    if (e instanceof Anthropic.APIError) throw new ExtractError(`Claude ${e.status ?? ''}: ${e.message}`);
    throw e;
  }

  if (response.stop_reason === 'refusal') throw new ExtractError(`Claude refusal: ${response.stop_details?.category ?? 'unknown'}`);
  if (response.stop_reason === 'max_tokens') throw new ExtractError('Claude: 출력이 잘림(max_tokens)');
  const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text;
  if (!text) throw new ExtractError('Claude: empty output');

  let patch: Partial<TripConditions>;
  try {
    patch = fillNulls(EXTRACT_SCHEMA as Schema, parseJsonObject(text)) as Partial<TripConditions>;
  } catch {
    throw new ExtractError('Claude: output is not JSON');
  }
  return {
    patch,
    usage: {
      model: response.model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      durationMs: Date.now() - started,
    },
  };
}
