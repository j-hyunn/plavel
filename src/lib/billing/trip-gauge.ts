import 'server-only';
import type { TripConditions } from '@/lib/agent/conditions';
import { createAdminClient } from '@/lib/supabase/admin';
import { gaugeLimit, type Gauge } from './gauge';

/**
 * 여행 행과 수정 게이지(DB). 게이지 칸은 사용자가 못 바꾸고 서버(비밀 키)만 바꿉니다.
 * 일정 내용(plan)은 여기서 저장하지 않습니다: 화면이 PUT /api/trips/:id로 저장하고(5.1, src/lib/trips/store.ts) 구글 장소 내용은 그때 뺍니다.
 * DB가 없거나 실패해도 일정 생성·수정은 막지 않습니다(게이지만 null).
 */

const num = (v: unknown) => (v == null ? NaN : Number(v));

function toGauge(row: { used_krw?: unknown; limit_krw?: unknown; gauge_used_krw?: unknown; gauge_limit_krw?: unknown } | null | undefined): Gauge | null {
  if (!row) return null;
  const used = num(row.used_krw ?? row.gauge_used_krw);
  const limit = num(row.limit_krw ?? row.gauge_limit_krw);
  return Number.isFinite(used) && Number.isFinite(limit) ? { used, limit } : null;
}

/** 여행 목록 칸(여행지·날짜·인원). 조건이 아직 덜 모였으면 빈 값 */
function listFields(c: TripConditions) {
  return {
    title: c.destination ? `${c.destination.city} 여행` : '새 여행',
    destinations: c.destination ? [c.destination.city] : [],
    is_domestic: c.destination?.isDomestic ?? null,
    start_date: c.startDate,
    end_date: c.endDate,
    travelers: c.travelers,
    conditions: c,
  };
}

/**
 * 새 대화의 첫 차례에 여행 행을 바로 만듦(draft, 게이지 없음). 사이드바에 곧바로 보이고 대화가 이 행에 저장됨(5.1).
 * 일정이 나오면 createTrip이 같은 행을 ready로 바꾸고 게이지를 채움. 실패하면 null(대화는 막지 않음)
 */
export async function startTrip(userId: string, c: TripConditions): Promise<string | null> {
  try {
    const { data, error } = await createAdminClient()
      .from('trips')
      .insert({ user_id: userId, ...listFields(c), status: 'draft', plan_type: 'free' })
      .select('id')
      .single();
    if (error) throw error;
    return data.id as string;
  } catch (e) {
    console.error('[trip-gauge] 여행 시작 실패', e);
    return null;
  }
}

/**
 * 일정이 처음 나왔을 때 여행을 ready로 두고 무료 게이지를 채움.
 * 대화 첫 차례에 만든 행(tripId)이 있으면 그 행을 쓰고(게이지가 이미 있으면 그대로: 처음부터 다시 짜도 쓴 만큼은 남음),
 * 없거나(옛 화면·시작 실패) 지운 여행이면 새로 만듦
 */
export async function createTrip(userId: string, c: TripConditions, tripId: string | null = null): Promise<{ tripId: string; gauge: Gauge } | null> {
  try {
    const db = createAdminClient();
    const domestic = c.destination?.isDomestic ?? true;
    const limit = gaugeLimit('free', domestic);
    const fields = { ...listFields(c), is_domestic: domestic, status: 'ready' };
    if (tripId) {
      const { data, error } = await db
        .from('trips')
        .update(fields)
        .eq('id', tripId)
        .eq('user_id', userId)
        .neq('status', 'archived')
        .select('id, gauge_used_krw, gauge_limit_krw')
        .maybeSingle();
      if (error) throw error;
      if (data) {
        if (data.gauge_limit_krw != null) {
          const gauge = toGauge(data);
          if (gauge) return { tripId, gauge };
        }
        const { data: filled, error: fillError } = await db
          .from('trips')
          .update({ gauge_limit_krw: limit })
          .eq('id', tripId)
          .eq('user_id', userId)
          .is('gauge_limit_krw', null)
          .select('gauge_used_krw, gauge_limit_krw')
          .maybeSingle();
        if (fillError) throw fillError;
        // 다른 요청이 먼저 채웠으면 다시 읽음
        const gauge = toGauge(filled) ?? (await readGauge(tripId, userId));
        return gauge ? { tripId, gauge } : null;
      }
    }
    const { data, error } = await db
      .from('trips')
      .insert({ user_id: userId, ...fields, plan_type: 'free', gauge_limit_krw: limit })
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
