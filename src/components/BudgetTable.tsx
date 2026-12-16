'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from './ui/input-group';
import { cn } from '@/lib/utils';
import { Notice } from './Notice';

export type BudgetItem = {
  label: string;
  icon?: ReactNode;
  /** 1인 금액(원) */
  amount: number;
  /** 외화 원래 가격. 예: ¥ 12,000 */
  foreign?: string;
  /** 표로 잡은 대략값이면 "추정" 표시 */
  estimated?: boolean;
  /** 계산 근거 한 줄. 예: "가성비 호텔 3박 방 1개 1박 대략 ₩120,000" */
  note?: string;
  /** 아예 빠진 이유. 있으면 금액 대신 이 말을 쓰고 합계에 넣지 않음. 예: "항공권 있음" */
  excluded?: string;
  /** 예산과 비교하는 합계에 넣는지(기본 true). false면 "예산 밖"으로 표시 */
  counted?: boolean;
  /** 줄 아래 붙는 것. 예: <PriceInput /> */
  action?: ReactNode;
};

export type BudgetTableProps = {
  items: BudgetItem[];
  /** 사용자가 말한 1인 예산(원). 없으면 남은 금액 줄을 숨깁니다 */
  budget?: number;
  /** 예: 2026-12-06 10:00 기준 · 1엔 = 9.1원 */
  asOf?: ReactNode;
  /** 예산을 넘었을 때 경고 아래 문장(줄일 방법). 없으면 기본 문장 */
  overText?: ReactNode;
  /** 예산을 넘었을 때 보여 줄 대안 행동 */
  overAction?: ReactNode;
  className?: string;
};

const won = (n: number) => `₩ ${n.toLocaleString('ko-KR')}`;
const counts = (i: BudgetItem) => !i.excluded && i.counted !== false;

/**
 * 예산 탭. 항목별 1인 금액과 합계, 입력 예산 대비 남은 금액. 외화는 원화 아래에 함께 씁니다.
 * 대략값은 "추정", 예산 비교에서 뺀 항목(항공 제외 예산 등)은 "예산 밖"으로 표시하고 합계에 넣지 않습니다.
 */
export function BudgetTable({ items, budget, asOf, overText, overAction, className }: BudgetTableProps) {
  const total = items.filter(counts).reduce((s, i) => s + i.amount, 0);
  const left = budget != null ? budget - total : null;
  const max = Math.max(...items.filter((i) => !i.excluded).map((i) => i.amount), 1);
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {left != null && left < 0 ? (
        <Notice kind="warning" title={`예산보다 1인 ${won(-left)} 많아요`} action={overAction}>
          {overText ?? '숙소 지역이나 식당을 바꾸면 줄일 수 있어요.'}
        </Notice>
      ) : null}
      <Card className="gap-0 py-0">
        <div className="flex items-baseline justify-between gap-3 border-b border-line-subtle py-3">
          <span className="text-label text-fg-secondary">1인 기준</span>
          {asOf ? <span className="text-right text-caption text-fg-tertiary">{asOf}</span> : null}
        </div>
        <ul className="divide-y divide-line-subtle">
          {items.map((i) => (
            <li key={i.label} className="flex flex-col gap-2 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="inline-flex flex-wrap items-center gap-2 text-body text-fg [&_svg]:size-4.5 [&_svg]:text-fg-tertiary">
                    {i.icon}
                    {i.label}
                    {i.estimated && !i.excluded ? <Badge>추정</Badge> : null}
                    {!i.excluded && i.counted === false ? <Badge tone="outline">예산 밖</Badge> : null}
                  </span>
                  {i.note ? <span className="text-caption text-fg-tertiary">{i.note}</span> : null}
                </span>
                {i.excluded ? (
                  <span className="text-label whitespace-nowrap text-fg-tertiary">{i.excluded}</span>
                ) : (
                  <span className="flex flex-col items-end">
                    <span className={cn('text-numeric whitespace-nowrap', i.counted === false ? 'text-fg-tertiary' : 'text-fg')}>{won(i.amount)}</span>
                    {i.foreign ? <span className="text-caption whitespace-nowrap text-fg-tertiary">{i.foreign}</span> : null}
                  </span>
                )}
              </div>
              {i.excluded ? null : (
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
                  <div className={cn('h-full rounded-full', i.counted === false ? 'bg-line' : 'bg-primary')} style={{ width: `${(i.amount / max) * 100}%` }} />
                </div>
              )}
              {i.action}
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-1 border-t border-line py-3">
          <div className="flex items-center justify-between">
            <span className="text-body-strong text-fg">합계</span>
            <span className="text-numeric whitespace-nowrap text-primary">{won(total)}</span>
          </div>
          {left != null ? (
            <div className="flex items-center justify-between">
              <span className="text-secondary text-fg-secondary">예산 {won(budget!)} 중</span>
              <span className={cn('text-label font-semibold whitespace-nowrap', left < 0 ? 'text-danger-fg' : 'text-success-fg')}>
                {left < 0 ? `${won(-left)} 초과` : `${won(left)} 남음`}
              </span>
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

export type PriceInputProps = {
  /** 지금 넣어 둔 실제 가격(원, 일행 전체). 없으면 추정값을 쓰는 중 */
  value?: number | null;
  /** 함께 가는 사람 수. 2명 이상이면 "N명 합계"로 받음 */
  people: number;
  /** 넣기(원) 또는 추정으로 되돌리기(null). 끝날 때까지 칸을 막음 */
  onSubmit: (krw: number | null) => void | Promise<void>;
  /** 예: "숙소" (입력칸 이름) */
  label: string;
  disabled?: boolean;
  /** 넣을 수 있는 가장 큰 금액(원) */
  max?: number;
};

const digits = (s: string) => s.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');

/**
 * 예산표 한 줄 아래의 실제 가격 입력. 예약 사이트에서 본 금액(일행 전체)을 넣으면 그 항목이 "추정"에서 실제 값으로 바뀝니다.
 * 닫혀 있을 땐 "실제 가격 넣기" 링크 버튼, 넣은 뒤엔 넣은 금액과 고치기·되돌리기.
 */
export function PriceInput({ value, people, onSubmit, label, disabled, max = 100_000_000 }: PriceInputProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const n = text ? Number(text) : NaN;
  const valid = Number.isFinite(n) && n > 0 && n <= max;
  const who = people > 1 ? `${people}명 합계` : '1명';

  const run = async (krw: number | null) => {
    setBusy(true);
    try {
      await onSubmit(krw);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && !busy) void run(n);
  };

  if (!open) {
    return value != null ? (
      <div className="flex flex-wrap items-center gap-x-1 text-caption text-fg-secondary">
        <span>
          직접 넣은 가격 {won(value)}
          {people > 1 ? ` (${who})` : ''}
        </span>
        <Button variant="link" size="sm" className="h-auto px-1 text-caption" disabled={disabled || busy} onClick={() => (setText(String(value)), setOpen(true))}>
          고치기
        </Button>
        <Button variant="link" size="sm" className="h-auto px-1 text-caption text-fg-secondary" disabled={disabled || busy} onClick={() => void run(null)}>
          추정으로 되돌리기
        </Button>
      </div>
    ) : (
      <Button variant="link" size="sm" className="h-auto self-start px-0 text-caption" disabled={disabled} onClick={() => (setText(''), setOpen(true))}>
        예약했나요? 실제 가격 넣기
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <InputGroup className="h-9 flex-1">
        <InputGroupAddon>
          <InputGroupText className="pl-2">₩</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          autoFocus
          inputMode="numeric"
          aria-label={`${label} 실제 가격(${who}, 원)`}
          placeholder={people > 1 ? `${who} 금액` : '금액'}
          className="h-9 px-1 text-numeric"
          value={text ? Number(text).toLocaleString('ko-KR') : ''}
          aria-invalid={text !== '' && !valid}
          disabled={busy}
          onChange={(e) => setText(digits(e.target.value).slice(0, 10))}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText className="pr-2 text-caption text-fg-tertiary">{who}</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <Button type="submit" size="sm" disabled={!valid || busy}>
        넣기
      </Button>
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
        취소
      </Button>
    </form>
  );
}
