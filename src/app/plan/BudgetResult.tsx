'use client';

import type { ReactNode } from 'react';
import { BedDouble, Plane, Ticket, TrainFront, TramFront, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import { BudgetTable, EmptyState, PriceInput, type BudgetItem } from '@/components';
import { OVERRIDABLE, OVERRIDE_MAX_KRW, type BudgetKey, type BudgetLine, type BudgetOverride } from '@/lib/agent/budget';
import { EXCHANGE_ATTRIBUTION } from '@/lib/exchange-parse';
import type { ApiError, BudgetRequest, BudgetResponse, TripConditions, TripPlan, TripBudget } from '@/lib/types';

const ICON: Record<BudgetKey, ReactNode> = {
  flight: <Plane />,
  lodging: <BedDouble />,
  intercity: <TrainFront />,
  local: <TramFront />,
  food: <Utensils />,
  entrance: <Ticket />,
};

/** 외화 병기. 예: 12,000 JPY */
function foreign(l: BudgetLine): string | undefined {
  if (!l.local) return undefined;
  const digits = l.local.currency === 'KRW' || l.local.amount >= 100 ? 0 : 2;
  return `${l.local.amount.toLocaleString('ko-KR', { maximumFractionDigits: digits })} ${l.local.currency}`;
}

async function postBudget(body: BudgetRequest): Promise<TripBudget | null> {
  const res = await fetch('/api/agent/budget', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => null)) as BudgetResponse | ApiError | null;
  if (!res.ok || !data || 'error' in data) throw new Error(data && 'error' in data ? data.error : `HTTP ${res.status}`);
  return data.budget;
}

/**
 * 결과 칸 예산 탭(WBS 4.4). 1인 합계·예산 대비, 항목 비율 막대, 항목별 1인 금액(대략값은 "약").
 * 항공·숙소·KTX는 예약 사이트에서 본 실제 가격(일행 전체)을 넣으면 서버(`/api/agent/budget`)가 다시 세고,
 * 새 예산을 onBudget으로 올려 일정(plan.budget)에 넣어 둡니다(이후 수정에도 넣은 값이 이어짐).
 * disabled: 대화가 답을 기다리는 중(그 답이 일정을 덮으므로 그동안은 못 넣게)
 */
export function BudgetResult({ plan, conditions, onBudget, disabled }: { plan: TripPlan; conditions: TripConditions; onBudget?: (budget: TripBudget | null) => void; disabled?: boolean }) {
  const budget = plan.budget;
  if (!budget) return <EmptyState title="예산을 계산하지 못했어요" description="여행지를 알 수 없어 1인 예산을 셀 수 없었어요." />;
  const override: BudgetOverride = budget.override ?? {};

  const submit = async (key: BudgetKey, krw: number | null) => {
    const next: BudgetOverride = { ...override };
    if (krw == null) delete next[key];
    else next[key] = krw;
    try {
      onBudget?.(await postBudget({ conditions, plan, override: next }));
      toast(krw == null ? '어림값으로 되돌렸어요.' : '넣은 가격으로 다시 계산했어요.');
    } catch (e) {
      console.error('[budget] 다시 계산 실패', e);
      toast(String(e).includes('login_required') ? '로그인하면 실제 가격을 넣을 수 있어요.' : '예산을 다시 계산하지 못했어요. 잠시 뒤 다시 해 주세요.');
    }
  };

  const items: BudgetItem[] = budget.lines.map((l) => ({
    label: l.label,
    icon: ICON[l.key],
    amount: l.perPersonKrw,
    foreign: foreign(l),
    estimated: l.estimated,
    // 넣은 가격은 입력칸 줄이 보여 주므로 근거 줄은 숨김
    note: override[l.key] != null ? undefined : l.note,
    excluded: l.excluded ?? undefined,
    counted: l.counted,
    action:
      onBudget && !l.excluded && OVERRIDABLE.includes(l.key) ? (
        <PriceInput label={l.label} value={override[l.key] ?? null} people={budget.people} max={OVERRIDE_MAX_KRW} disabled={disabled} onSubmit={(krw) => submit(l.key, krw)} />
      ) : undefined,
  }));

  const rate = budget.rate;
  return (
    <div className="flex flex-col gap-3">
      <BudgetTable
        items={items}
        budget={budget.limitKrw ?? undefined}
        overText={budget.tips.join(' ') || undefined}
        asOf={
          <>
            {budget.people > 1 ? `${budget.people}명이 나눠 낸다고 보고 1인 금액으로 셌어요. ` : ''}
            &quot;약&quot;은 여행지 평균 가격으로 어림한 값이라 실제와 다를 수 있어요.
            {budget.scope === 'excl_flight' ? ' 말씀하신 예산엔 항공이 빠져 있어 항공은 합계에 넣지 않았어요.' : ''}
            {budget.scope === 'excl_flight_lodging' ? ' 말씀하신 예산엔 항공·숙소가 빠져 있어 둘은 합계에 넣지 않았어요.' : ''}
            {rate ? (
              <>
                {' '}
                환율 1 {rate.currency} = {rate.krw.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}원
                {rate.fallback ? '(대략)' : rate.date ? `(${rate.date})` : ''}
                {!rate.fallback ? (
                  // 환율 API 약관: 환율을 쓰는 화면에 출처 링크
                  <>
                    {' · '}
                    <a href={EXCHANGE_ATTRIBUTION.url} target="_blank" rel="noreferrer" className="underline">
                      {EXCHANGE_ATTRIBUTION.label}
                    </a>
                  </>
                ) : null}
              </>
            ) : null}
          </>
        }
      />
    </div>
  );
}
