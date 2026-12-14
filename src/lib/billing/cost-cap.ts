/**
 * 서비스 비용 상한 설정값 자리 (WBS 3.6, 결정 15). 순수 함수만.
 * 숫자는 출시 직전에 정하고(7.10) 환경 변수에 넣습니다. 비워 두면 상한 없음.
 * 넘었을 때 생성을 멈추고 알리는 동작은 6.6에서 이 함수를 API 앞에 붙여 만듭니다(지금은 막지 않음).
 * 쓴 돈은 ai_calls.cost_krw(운영 단가) 합계로 셉니다. 기준 시각은 한국 시간 자정·1일.
 *  - AI_COST_CAP_DAILY_KRW: 서비스 전체 하루
 *  - AI_COST_CAP_MONTHLY_KRW: 서비스 전체 한 달
 *  - AI_COST_CAP_USER_DAILY_KRW: 사용자 1명 하루(수정 게이지와 별개의 남용 방지, tokens.md 105)
 */

export type CostCaps = { dailyKrw: number | null; monthlyKrw: number | null; userDailyKrw: number | null };
export type CostSpent = { dayKrw: number; monthKrw: number; userDayKrw?: number | null };
export type CostCapHit = 'daily' | 'monthly' | 'user_daily';

function capValue(v: string | undefined): number | null {
  if (v == null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function readCostCaps(env: Record<string, string | undefined> = process.env): CostCaps {
  return {
    dailyKrw: capValue(env.AI_COST_CAP_DAILY_KRW),
    monthlyKrw: capValue(env.AI_COST_CAP_MONTHLY_KRW),
    userDailyKrw: capValue(env.AI_COST_CAP_USER_DAILY_KRW),
  };
}

/** 걸린 상한(여럿이면 넓은 것부터: 월 → 하루 → 사용자). 상한 이상이면 걸림. 없으면 null */
export function costCapHit(caps: CostCaps, spent: CostSpent): CostCapHit | null {
  if (caps.monthlyKrw != null && spent.monthKrw >= caps.monthlyKrw) return 'monthly';
  if (caps.dailyKrw != null && spent.dayKrw >= caps.dailyKrw) return 'daily';
  if (caps.userDailyKrw != null && spent.userDayKrw != null && spent.userDayKrw >= caps.userDailyKrw) return 'user_daily';
  return null;
}

const KST_MS = 9 * 3600_000;

/** 한국 시간 오늘 0시 / 이번 달 1일 0시(UTC ISO) */
export function kstPeriodStart(period: 'day' | 'month', now = new Date()): string {
  const k = new Date(now.getTime() + KST_MS);
  const start = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), period === 'day' ? k.getUTCDate() : 1);
  return new Date(start - KST_MS).toISOString();
}
