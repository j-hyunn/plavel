import 'server-only';
import { aiProvider, serverEnv, type AiProvider } from '@/lib/env';
import { extractWithOpenAI, type ExtractInput, type ExtractResult } from './extract';
import { extractWithClaude } from './extract-claude';

/**
 * 조건 이해 AI 고르기. 개발(로컬·미리보기)은 Claude, 운영은 OpenAI(`aiProvider()`, AI_PROVIDER로 바꿈).
 */
export type ChatAi = { provider: AiProvider; model: string; apiKey: string; ready: boolean };

export function chatAi(): ChatAi {
  const env = serverEnv();
  const provider = aiProvider();
  if (provider === 'claude') {
    // 키가 없어도 로컬에선 `ant auth login` 프로필로 될 수 있어 막지 않음. Vercel에선 키가 있어야 함.
    return { provider, model: env.anthropicChatModel, apiKey: env.anthropicApiKey, ready: Boolean(env.anthropicApiKey) || !process.env.VERCEL };
  }
  return { provider, model: env.openaiChatModel, apiKey: env.openaiApiKey, ready: Boolean(env.openaiApiKey) };
}

/** 일정 생성 AI. 운영은 OPENAI_PLAN_MODEL(결정 14: gpt-6.1-terra), 개발은 조건 이해와 같은 Claude 모델 */
export function planAi(): ChatAi {
  const ai = chatAi();
  return ai.provider === 'openai' ? { ...ai, model: serverEnv().openaiPlanModel } : ai;
}

/** 사용자 말 하나에서 조건을 뽑습니다(새로 말한 값만). */
export function extractConditions(input: ExtractInput, ai: ChatAi = chatAi(), timeoutMs?: number): Promise<ExtractResult> {
  return ai.provider === 'claude'
    ? extractWithClaude(input, { apiKey: ai.apiKey, model: ai.model, timeoutMs })
    : extractWithOpenAI(input, { apiKey: ai.apiKey, model: ai.model, timeoutMs });
}
