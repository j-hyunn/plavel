'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from './ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from './ui/input-group';
import { cn } from '@/lib/utils';
import { formatWon } from '@/lib/agent/conditions';

export type BudgetItem = {
  label: string;
  icon?: ReactNode;
  /** 1인 금액(원) */
  amount: number;
  /** 외화 원래 가격. 예: ¥ 12,000 */
  foreign?: string;
  /** 표로 잡은 대략값이면 "추정" 표시 */
  estimated?: boolean;
  /** 계산 근거 한 줄. 예: "가성비 호텔 3박 방 1개 1박 대략 12만 원" */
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

/** 다른 화면과 같은 원화 표기("350,000원", "692,390원") */
const won = formatWon;
const counts = (i: BudgetItem) => !i.excluded && i.counted !== false;

/** 항목 색: 서로 잘 갈리는 지도 날짜 색(day-1…)을 빌려 비율 막대 칸과 목록 점을 맞춤 */
const SHADES = [
  { bar: 'bg-day-1', icon: 'text-day-1' },
  { bar: 'bg-day-3', icon: 'text-day-3' },
  { bar: 'bg-day-2', icon: 'text-day-2' },
  { bar: 'bg-day-4', icon: 'text-day-4' },
  { bar: 'bg-day-5', icon: 'text-day-5' },
  { bar: 'bg-day-6', icon: 'text-day-6' },
  { bar: 'bg-day-7', icon: 'text-day-7' },
];

/**
 * 예산 탭. 맨 위에 1인 합계(크게)와 예산 대비, 항목 비율을 한 줄 막대로, 그 아래 항목 목록.
 * 대략값은 금액 앞에 "약", 예산 비교에서 뺀 항목(항공 제외 예산 등)은 "예산 밖"으로 적고 합계·막대에 넣지 않습니다.
 */
export function BudgetTable({ items, budget, asOf, overText, overAction, className }: BudgetTableProps) {
  const counted = items.filter(counts);
  const total = counted.reduce((s, i) => s + i.amount, 0);
  const left = budget != null ? budget - total : null;
  const over = left != null && left < 0;
  const anyEstimated = counted.some((i) => i.estimated);
  // 막대 칸: 합계에 들어간 항목을 순서대로. 예산이 합계보다 크면 남은 몫을 빈칸으로
  const scale = Math.max(total, budget ?? 0, 1);
  const shade = new Map(counted.map((i, n) => [i.label, SHADES[n % SHADES.length]]));
  return (
    <div className={cn('flex flex-col gap-6', className)}>
      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-label text-fg-secondary">1인 예상 경비</span>
          <span className="text-large-title text-fg tabular-nums">
            {anyEstimated ? <span className="mr-1 text-title text-fg-tertiary">약</span> : null}
            {won(total)}
          </span>
          {left != null ? (
            <span className={cn('text-secondary', over ? 'text-danger-fg' : 'text-fg-secondary')}>
              예산 {won(budget!)} · {over ? `${won(-left)} 넘어요` : `${won(left)} 남아요`}
            </span>
          ) : null}
        </div>
        {total > 0 ? (
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
            {counted.map((i) => (
              <div key={i.label} className={cn('h-full first:rounded-l-full last:rounded-r-full', shade.get(i.label)?.bar)} style={{ width: `${(i.amount / scale) * 100}%` }} />
            ))}
          </div>
        ) : null}
        {over ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-secondary text-fg-secondary">{overText ?? '숙소 지역이나 식당을 바꾸면 줄일 수 있어요.'}</p>
            {overAction}
          </div>
        ) : null}
      </section>

      <ul className="flex flex-col">
        {items.map((i) => (
          <li key={i.label} className="flex flex-col gap-2 border-t border-line-subtle py-3.5 first:border-t-0 first:pt-0">
            <div className="flex items-start gap-3">
              <span className={cn('mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-sunken [&_svg]:size-[18px]', shade.get(i.label)?.icon ?? 'text-fg-tertiary')}>
                {i.icon}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-body text-fg">{i.label}</span>
                {i.note || (!i.excluded && i.counted === false) ? (
                  <span className="text-caption text-fg-tertiary">{[!i.excluded && i.counted === false ? '예산 밖' : null, i.note].filter(Boolean).join(' · ')}</span>
                ) : null}
              </span>
              {i.excluded ? (
                <span className="mt-1 text-secondary whitespace-nowrap text-fg-tertiary">{i.excluded}</span>
              ) : (
                <span className="flex flex-col items-end">
                  <span className={cn('text-body-strong whitespace-nowrap tabular-nums', i.counted === false ? 'text-fg-tertiary' : 'text-fg')}>
                    {i.estimated ? <span className="mr-0.5 font-normal text-fg-tertiary">약</span> : null}
                    {won(i.amount)}
                  </span>
                  {i.foreign ? <span className="text-caption whitespace-nowrap text-fg-tertiary tabular-nums">{i.foreign}</span> : null}
                </span>
              )}
            </div>
            {i.action ? <div className="pl-12">{i.action}</div> : null}
          </li>
        ))}
      </ul>

      {asOf ? <p className="-mt-3 text-caption text-fg-tertiary">{asOf}</p> : null}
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
          되돌리기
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
        <InputGroupInput
          autoFocus
          inputMode="numeric"
          aria-label={`${label} 실제 가격(${who}, 원)`}
          placeholder={people > 1 ? `${who} 금액` : '금액'}
          className="h-9 pr-1 pl-3 text-numeric"
          value={text ? Number(text).toLocaleString('ko-KR') : ''}
          aria-invalid={text !== '' && !valid}
          disabled={busy}
          onChange={(e) => setText(digits(e.target.value).slice(0, 10))}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText className="pr-2 text-caption text-fg-tertiary">원 · {who}</InputGroupText>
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
