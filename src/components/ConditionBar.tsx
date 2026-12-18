'use client';

import { Fragment } from 'react';
import { cn } from '@/lib/utils';

export type ConditionBarProps = {
  /** 예: 12/20(토)–12/23(화) · 3박 4일 */
  dates?: string;
  /** 좁은 화면(640 미만)에서 쓸 짧은 날짜. 예: 12/20–23 · 3박 4일. 없으면 dates */
  datesShort?: string;
  /** 예: 2명 */
  people?: string;
  /** 예: 1인 70만 원 */
  budget?: string;
  /** 예: 항공권 있음. 비행기를 안 타는 국내 여행이면 "KTX"처럼 가는 수단 */
  flight?: string;
  /** false면 넷째 칸을 항공권 대신 "이동"으로 봅니다(미정일 때 "이동 미정"). 기본 true */
  flightTrip?: boolean;
  /** 항목을 누르면 그 조건을 고치는 대화로 이어집니다 */
  onEdit?: (field: 'dates' | 'people' | 'budget' | 'flight') => void;
  className?: string;
};

/**
 * 조건 요약: 상단 바 제목 아래 작은 부제목 한 줄("12/20–23 · 3박 4일 · 2명 · 1인 80만 원 · 항공권 아직").
 * 상자·아이콘 없이 글자만, 항목마다 누르면 그 조건을 고치는 질문이 나옴. 아직 모르는 조건은 "미정"으로 흐리게.
 * 좁은 화면은 짧은 날짜로 한 줄에 맞추고, 그래도 넘치면 옆으로 밀리며 양 끝이 흐려짐.
 */
export function ConditionBar({ dates, datesShort, people, budget, flight, flightTrip = true, onEdit, className }: ConditionBarProps) {
  const items: Array<{ id: 'dates' | 'people' | 'budget' | 'flight'; value?: string; short?: string; label: string }> = [
    { id: 'dates', value: dates, short: datesShort, label: '날짜' },
    { id: 'people', value: people, label: '인원' },
    { id: 'budget', value: budget, label: '예산' },
    { id: 'flight', value: flight, label: flightTrip ? '항공권' : '이동' },
  ];
  return (
    <div
      className={cn(
        'overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        '[mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent)]',
        className,
      )}
    >
      <div className="mx-auto flex w-max items-center px-3 text-secondary text-fg-secondary">
        {items.map(({ id, value, short, label }, i) => (
          <Fragment key={id}>
            {i ? (
              <span aria-hidden className="text-fg-tertiary">
                ·
              </span>
            ) : null}
            <button
              type="button"
              aria-label={`${label}: ${value ?? '미정'}, 고치기`}
              onClick={() => onEdit?.(id)}
              className={cn(
                'h-11 shrink-0 cursor-pointer rounded-full px-2 whitespace-nowrap transition-colors hover:bg-surface-hover hover:text-fg',
                'focus-visible:outline-2 focus-visible:outline-focus',
                value ? undefined : 'text-fg-placeholder',
              )}
            >
              {value ? (
                short && short !== value ? (
                  <>
                    <span className="sm:hidden">{short}</span>
                    <span className="max-sm:hidden">{value}</span>
                  </>
                ) : (
                  value
                )
              ) : (
                `${label} 미정`
              )}
            </button>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
