import 'server-only';
import type { TripConditions } from '@/lib/agent/conditions';
import type { AiUsage } from '@/lib/agent/llm';
import { createAdminClient } from '@/lib/supabase/admin';
import { aiCostKrw, gaugeLimit, type Gauge } from './gauge';

/**
 * 여행 행과 수정 게이지(DB). 게이지 칸은 사용자가 못 바꾸고 서버(비밀 키)만 바꿉니다.
 * 일정 내용(plan)은 저장하지 않습니다: 구글 장소의 이름·평점·영업시간은 약관상 저장할 수 없어서 계획 저장(5.x)에서 따로 풉니다.
 * DB가 없거나 실패해도 일정 생성·수정은 막지 않습니다(게이지만 null).
 */

const num = (v: unknown) => (v == null ? NaN : Number(v));

function toGauge(row: { used_krw?: unknown; limit_krw?: unknown; gauge_used_krw?: unknown; gauge_limit_krw?: unknown } | null | undefined): Gauge | null {
  if (!row) return null;
  const used = num(row.used_krw ?? row.gauge_used_krw);
  const limit = num(row.limit_krw ?? row.gauge_limit_krw);
  return Number.isFinite(used) && Number.isFinite(limit) ? { used, limit } : null;
}

/** 일정이 처음 나왔을 때 여행 행을 만들고 무료 게이지를 채움 */
export async function createTrip(userId: string, c: TripConditions): Promise<{ tripId: string; gauge: Gauge } | null> {
  try {
    const domestic = c.destination?.isDomestic ?? true;
    const { data, error } = await createAdminClient()
      .from('trips')
      .insert({
        user_id: userId,
        title: c.destination ? `${c.destination.city} 여행` : '새 여행',
        destinations: c.destination ? [c.destination.city] : [],
        is_domestic: domestic,
        start_date: c.startDate,
        end_date: c.endDate,
        travelers: c.travelers,
        conditions: c,
        status: 'ready',
        plan_type: 'free',
        gauge_limit_krw: gaugeLimit('free', domestic),
      })
      .select('id, gauge_used_krw, gauge_limit_krw')
      .single();
    if (error) throw error;
    const gauge = toGauge(data);
    return gauge ? { tripId: data.id as string, gauge } : null;
  } catch (e) {
    console.error('[trip-gauge] 여행 만들기 실패', e);
    return null;
  }
}

/** 본인 여행의 게이지. 없거나 남의 여행이면 null */
export async function readGauge(tripId: string, userId: string): Promise<Gauge | null> {
  const { data, error } = await createAdminClient().from('trips').select('gauge_used_krw, gauge_limit_krw').eq('id', tripId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return toGauge(data);
}

/** 쓴 원가만큼 게이지를 줄임(한 문장으로 더해서 동시에 고쳐도 빠지지 않음) */
export async function chargeGauge(tripId: string, userId: string, costKrw: number): Promise<Gauge | null> {
  const { data, error } = await createAdminClient().rpc('use_trip_gauge', { p_trip: tripId, p_user: userId, p_cost: costKrw });
  if (error) throw error;
  return toGauge(Array.isArray(data) ? data[0] : data);
}

/** AI 호출 기록(원가는 운영 단가 기준 원화도 함께). 실패해도 무시 */
export async function logAiCalls(x: { userId: string | null; tripId: string | null; purpose: string; usage: AiUsage[]; provider: 'claude' | 'openai' }) {
  if (!x.usage.length) return;
  try {
    const { error } = await createAdminClient()
      .from('ai_calls')
      .insert(
        x.usage.map((u) => {
          const krw = aiCostKrw([u]);
          return {
            user_id: x.userId,
            trip_id: x.tripId,
            provider: x.provider === 'claude' ? 'anthropic' : 'openai',
            model: u.model,
            purpose: x.purpose,
            input_tokens: u.inputTokens,
            output_tokens: u.outputTokens,
            cost_krw: krw,
            duration_ms: u.durationMs,
          };
        }),
      );
    if (error) throw error;
  } catch (e) {
    console.error('[trip-gauge] AI 호출 기록 실패', e);
  }
}
