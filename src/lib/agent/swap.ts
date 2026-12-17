/**
 * "다른 곳으로 바꾸기" (WBS 4.8) 응답 모양과 화면이 고른 곳을 일정에 넣는 함수. 웹·앱이 같이 씁니다(서버 전용 코드 금지).
 * 바꿀 곳 찾기·구간·검증은 서버(plan-swap.ts, POST /api/agent/plan/swap).
 */
import type { TripBudget } from './budget';
import type { PlaceCategory } from '@/lib/places/types';
import type { PlanDay, PlanItem, TripPlan } from './plan';
import type { PlanIssue } from './validate';

/** 바꿀 곳 하나. 고르면 그날(day)·예산·남은 문제를 그대로 일정에 넣음(applySwap) */
export type SwapOption = {
  /** 그날 안에서 새로 들어온 곳의 번호(day.items 중 하나) */
  candidateId: string;
  /** 바꾼 뒤의 그날 전체(실제 이동 구간·시간표를 다시 맞춘 것, 검증 통과) */
  day: PlanDay;
  /** 바꾼 뒤 다시 센 예산(예산 탭에서 넣은 실제 가격은 이어 감) */
  budget: TripBudget | null;
  /** 바꾼 뒤 일정 전체의 남은 문제 */
  issues: PlanIssue[];
};

/** 고른 곳의 일정 칸 */
export const swapItem = (o: SwapOption): PlanItem | undefined => o.day.items.find((i) => i.candidateId === o.candidateId);

/** 고른 곳을 일정에 넣은 새 일정. 다른 날·날씨·예약 링크는 그대로 */
export function applySwap(plan: TripPlan, o: SwapOption): TripPlan {
  return {
    ...plan,
    days: plan.days.map((d) => (d.day === o.day.day ? o.day : d)),
    budget: o.budget ?? plan.budget,
    checks: { ...plan.checks, issues: o.issues },
  };
}

/** 바꿀 수 없는 이유(화면 문구). null이면 바꿀 수 있음 */
export function swapBlocked(it: Pick<PlanItem, 'mustVisit' | 'place'>): string | null {
  if (it.mustVisit) return '꼭 갈 곳이라 바꾸지 않아요.';
  if (!SWAPPABLE.includes(it.place.category)) return '이곳은 바꿀 수 없어요.';
  return null;
}

const SWAPPABLE: PlaceCategory[] = ['식당', '카페', '관광지', '쇼핑', '기타'];

/** 바꾼 뒤 대화에 남기는 말. 예: "2일차 교리김밥 대신 경주 국수로 바꿨어요." */
export function swapMessage(day: number, from: string, to: string): string {
  return `${day}일차 ${from} 대신 ${to}${ro(to)} 바꿨어요. 이동과 시간표도 맞췄고, 수정 게이지는 쓰지 않았어요.`;
}

/** 조사 "로/으로": 받침이 없거나 ㄹ 받침이면 "로" */
export function ro(word: string): string {
  const ch = word.trim().replace(/[)\]'"’”.\s]+$/, '').slice(-1);
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return '(으)로';
  const jong = code % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}
