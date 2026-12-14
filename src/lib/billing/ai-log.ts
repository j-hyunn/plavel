import 'server-only';
import type { AiUsage } from '@/lib/agent/llm';
import { isSupabaseConfigured, serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { aiCallRow, type AiCallInput, type AiCallProvider, type AiPurpose } from './ai-cost';
import { costCapHit, kstPeriodStart, readCostCaps, type CostCapHit, type CostCaps, type CostSpent } from './cost-cap';

/**
 * AI 호출 기록 (WBS 3.6, docs/ai-calls.md). 호출마다 ai_calls에 모델·토큰·원가(실제 달러 + 운영 단가 원화)를 한 줄씩.
 * 기록이 실패해도(DB 없음 포함) 기능은 막지 않습니다.
 */

const canWrite = () => isSupabaseConfigured() && Boolean(serverEnv().supabaseSecretKey);

export async function logAiRows(rows: AiCallInput[]) {
  if (!rows.length || !canWrite()) return;
  try {
    const { error } = await createAdminClient().from('ai_calls').insert(rows.map(aiCallRow));
    if (error) throw error;
  } catch (e) {
    console.error('[ai-log] AI 호출 기록 실패', e);
  }
}

type Who = { userId?: string | null; tripId?: string | null; purpose: AiPurpose; provider: AiCallProvider };

/** 성공한 호출들(usage 하나가 AI 호출 한 번) */
export function logAiCalls(x: Who & { usage: AiUsage[] }) {
  const { usage, ...who } = x;
  return logAiRows(
    usage.map((u) => ({
      ...who,
      model: u.model,
      inputTokens: u.inputTokens,
      outputTokens: u.outputTokens,
      durationMs: u.durationMs,
    })),
  );
}

/** 실패한 호출(토큰은 모름). 앞서 성공한 호출이 있으면 usage로 함께 */
export function logAiFailure(x: Who & { model: string; error: unknown; usage?: AiUsage[] }) {
  const { error, usage = [], model, ...who } = x;
  const message = String(error instanceof Error ? error.message : error);
  return logAiRows([
    ...usage.map((u) => ({ ...who, model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, durationMs: u.durationMs })),
    { ...who, model, ok: false, error: message },
  ]);
}

/** 상한 판단에 쓸 지금까지 쓴 돈(운영 단가 원화). 한국 시간 오늘·이번 달 */
export async function aiSpentKrw(userId?: string | null, now = new Date()): Promise<CostSpent> {
  const db = createAdminClient();
  const sum = async (since: string, user: string | null) => {
    const { data, error } = await db.rpc('ai_cost_krw', { p_since: since, p_user: user });
    if (error) throw error;
    return Number(data ?? 0);
  };
  const day = kstPeriodStart('day', now);
  const [dayKrw, monthKrw, userDayKrw] = await Promise.all([sum(day, null), sum(kstPeriodStart('month', now), null), userId ? sum(day, userId) : Promise.resolve(null)]);
  return { dayKrw, monthKrw, userDayKrw };
}

/**
 * 비용 상한 확인 자리(6.6에서 API 앞에 붙임). 상한이 하나도 없으면 DB를 읽지 않음.
 * DB 오류면 막지 않음(null).
 */
export async function checkCostCap(userId?: string | null, caps: CostCaps = readCostCaps()): Promise<CostCapHit | null> {
  if (caps.dailyKrw == null && caps.monthlyKrw == null && caps.userDailyKrw == null) return null;
  if (!canWrite()) return null;
  try {
    return costCapHit(caps, await aiSpentKrw(userId));
  } catch (e) {
    console.error('[ai-log] 비용 합계 읽기 실패', e);
    return null;
  }
}
