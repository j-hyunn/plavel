import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { TripConditions } from './conditions';
import { buildPrompt, EXTRACT_SCHEMA, ExtractError, type ExtractInput, type ExtractResult } from './extract';

/**
 * 조건 이해를 Claude로 (개발용). 스키마·프롬프트는 OpenAI와 같고(extract.ts), 호출만 다릅니다.
 * Messages API + JSON 출력(output_config.format). 거절되면 서버가 다른 모델로 다시 돌립니다(fallbacks: default).
 */

type Schema = { [key: string]: unknown };

/** `type: ['string', 'null']` 모양을 `anyOf: [{type: 'string'}, {type: 'null'}]`로 바꿉니다(Claude 스키마는 anyOf로). */
function toClaudeSchema(node: unknown): unknown {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node;
  const out: Schema = { ...(node as Schema) };
  if (out.items) out.items = toClaudeSchema(out.items);
  if (out.properties && typeof out.properties === 'object') {
    out.properties = Object.fromEntries(Object.entries(out.properties as Schema).map(([k, v]) => [k, toClaudeSchema(v)]));
  }
  if (Array.isArray(out.type) && out.type.includes('null')) {
    const { type, enum: values, ...rest } = out;
    const base = (type as string[]).find((t) => t !== 'null');
    const nonNull: Schema = { ...rest, type: base };
    if (Array.isArray(values)) nonNull.enum = values.filter((x) => x !== null);
    return { anyOf: [nonNull, { type: 'null' }] };
  }
  return out;
}

export const CLAUDE_EXTRACT_SCHEMA = toClaudeSchema(EXTRACT_SCHEMA) as Schema;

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
      system,
      messages: [{ role: 'user', content: user }],
      // 값만 뽑는 일이라 깊게 생각할 필요가 없음(대화 응답 속도 우선)
      output_config: { effort: 'low', format: { type: 'json_schema', schema: CLAUDE_EXTRACT_SCHEMA } },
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
    patch = JSON.parse(text) as Partial<TripConditions>;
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
