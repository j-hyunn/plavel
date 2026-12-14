import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { ChatAi } from './ai';

/**
 * AI에 JSON 하나를 받아 오는 공통 호출 (조건 이해·뼈대가 같이 씀).
 * 운영은 OpenAI Responses API + 구조화 출력(strict), 개발은 Claude Messages API + 스키마를 프롬프트로.
 * Claude 구조화 출력은 null 허용 칸이 많은 조건 스키마를 받지 않아(union·optional 한도) 조건·뼈대는 프롬프트 방식, 일정(null 없음)은 구조화 출력(structured)입니다.
 */

export type JsonSchema = { [key: string]: unknown };

export type AiUsage = { model: string; inputTokens: number; outputTokens: number; durationMs: number };

/** AI 호출이 실패함(인증·한도·거절·형식). API는 502로 돌려줌 */
export class AiCallError extends Error {}
/** 답이 JSON 모양이 아님(Claude 프롬프트 방식에서 가끔 생김). 한 번 다시 부름 */
class NotJsonError extends AiCallError {}

export type JsonCall = {
  /** OpenAI 구조화 출력 이름 */
  name: string;
  system: string;
  user: string;
  schema: JsonSchema;
  maxTokens?: number;
  timeoutMs?: number;
  /**
   * Claude도 구조화 출력(output_config.format)으로 받기. 답이 늘 스키마에 맞는 JSON이 됨.
   * null 허용 칸이 많은 스키마(조건 이해)는 Claude가 받지 않아 끄고 프롬프트 방식으로 둠. 일정 스키마는 켬
   */
  structured?: boolean;
};

/** Claude가 비운 칸(원래 null 허용)을 null로 채워 OpenAI와 같은 모양으로 맞춥니다. */
export function fillNulls(schema: JsonSchema, value: unknown): unknown {
  if (Array.isArray(value) && schema.items) return value.map((v) => fillNulls(schema.items as JsonSchema, v));
  if (!value || typeof value !== 'object' || Array.isArray(value) || !schema.properties) return value;
  const props = schema.properties as Record<string, JsonSchema>;
  const out: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const [k, sub] of Object.entries(props)) out[k] = out[k] === undefined ? null : fillNulls(sub, out[k]);
  return out;
}

/** 답에서 JSON 객체 부분만 꺼냅니다(혹시 코드 블록으로 감싸 와도). */
function parseJsonObject(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object');
  return JSON.parse(text.slice(start, end + 1));
}

type ResponsesBody = {
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string; refusal?: string }> }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string } | null;
};

export async function openaiJson<T>(call: JsonCall, opts: { apiKey: string; model: string }): Promise<{ data: T; usage: AiUsage }> {
  const started = Date.now();
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model,
      input: [
        { role: 'system', content: call.system },
        { role: 'user', content: call.user },
      ],
      text: { format: { type: 'json_schema', name: call.name, strict: true, schema: call.schema } },
      ...(call.maxTokens ? { max_output_tokens: call.maxTokens } : {}),
      store: false,
    }),
    signal: AbortSignal.timeout(call.timeoutMs ?? 30_000),
  });
  const body = (await res.json().catch(() => ({}))) as ResponsesBody;
  if (!res.ok) throw new AiCallError(`OpenAI ${res.status}: ${body.error?.message ?? 'unknown error'}`);
  const content = body.output?.find((o) => o.type === 'message')?.content ?? [];
  const refusal = content.find((c) => c.type === 'refusal')?.refusal;
  if (refusal) throw new AiCallError(`OpenAI refusal: ${refusal}`);
  const text = content.find((c) => c.type === 'output_text')?.text;
  if (!text) throw new AiCallError('OpenAI: empty output');
  let data: T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    throw new AiCallError('OpenAI: output is not JSON');
  }
  return {
    data,
    usage: { model: opts.model, inputTokens: body.usage?.input_tokens ?? 0, outputTokens: body.usage?.output_tokens ?? 0, durationMs: Date.now() - started },
  };
}

/** apiKey가 비면 SDK가 `ant auth login` 프로필을 찾습니다. 거절되면 서버가 다른 모델로 다시 돌립니다(fallbacks: default). */
export async function claudeJson<T>(call: JsonCall, opts: { apiKey?: string; model: string }): Promise<{ data: T; usage: AiUsage }> {
  try {
    return await claudeJsonOnce<T>(call, opts);
  } catch (e) {
    // 구조화 출력이 아니라 스키마를 프롬프트로 줘서, 긴 답(일정)에서 가끔 JSON이 깨짐. 한 번만 다시
    if (!(e instanceof NotJsonError)) throw e;
    console.warn('[llm] Claude 답이 JSON이 아니어서 한 번 더 부름', e.message.slice(0, 200));
    return claudeJsonOnce<T>(call, opts);
  }
}

async function claudeJsonOnce<T>(call: JsonCall, opts: { apiKey?: string; model: string }): Promise<{ data: T; usage: AiUsage }> {
  const client = new Anthropic({ ...(opts.apiKey ? { apiKey: opts.apiKey } : {}), timeout: call.timeoutMs ?? 30_000, maxRetries: 1 });
  const outputRule = `\n\n출력: 아래 JSON 스키마에 맞는 JSON 객체 하나만 써. 설명·코드 블록 없이. 모르는 칸은 null(목록은 []).\n${JSON.stringify(call.schema)}`;
  const started = Date.now();

  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client.beta.messages.create({
      model: opts.model,
      max_tokens: call.maxTokens ?? 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: call.structured ? call.system : call.system + outputRule,
      messages: [{ role: 'user', content: call.user }],
      // 값을 뽑거나 짧게 묶는 일이라 깊게 생각할 필요가 없음(대화 응답 속도 우선)
      output_config: call.structured ? { effort: 'low', format: { type: 'json_schema', schema: call.schema } } : { effort: 'low' },
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AiCallError('Claude: 인증 실패(ANTHROPIC_API_KEY 확인)');
    if (e instanceof Anthropic.RateLimitError) throw new AiCallError('Claude: 요청 한도 초과');
    if (e instanceof Anthropic.APIError) throw new AiCallError(`Claude ${e.status ?? ''}: ${e.message}`);
    throw e;
  }

  if (response.stop_reason === 'refusal') throw new AiCallError(`Claude refusal: ${response.stop_details?.category ?? 'unknown'}`);
  if (response.stop_reason === 'max_tokens') throw new AiCallError('Claude: 출력이 잘림(max_tokens)');
  const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text;
  if (!text) throw new AiCallError('Claude: empty output');

  let data: T;
  try {
    data = fillNulls(call.schema, parseJsonObject(text)) as T;
  } catch (e) {
    // 깨진 곳 앞뒤만 남겨 원인을 볼 수 있게(사용자 말은 들어 있을 수 있어 서버 로그에만)
    const at = Number(/position (\d+)/.exec(String(e))?.[1] ?? -1) + Math.max(0, text.indexOf('{'));
    const where = at >= 0 ? text.slice(Math.max(0, at - 100), at + 40) : `${text.slice(0, 120)} … ${text.slice(-120)}`;
    throw new NotJsonError(`Claude: output is not JSON (${call.name}): ${String(e).slice(0, 80)} @ ${where}`);
  }
  return {
    data,
    usage: { model: response.model, inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens, durationMs: Date.now() - started },
  };
}

/** 고른 공급자로 JSON 하나 받기 */
export function aiJson<T>(call: JsonCall, ai: ChatAi): Promise<{ data: T; usage: AiUsage }> {
  return ai.provider === 'claude' ? claudeJson<T>(call, { apiKey: ai.apiKey, model: ai.model }) : openaiJson<T>(call, { apiKey: ai.apiKey, model: ai.model });
}
