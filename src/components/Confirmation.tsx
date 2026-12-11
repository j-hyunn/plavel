import type { ReactNode } from 'react';
import { CircleCheck, PencilLine, Sparkles } from 'lucide-react';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

export type ConfirmationItem = {
  /** lucide 아이콘. 16px로 그려집니다 */
  icon: ReactNode;
  /** 예: 날짜 */
  label: string;
  /** 비어 있으면 "미정"으로 흐리게 */
  value?: string;
  /** AI가 묻지 않고 기본값으로 채운 조건이면 true ("기본값" 꼬리표) */
  isDefault?: boolean;
};

export type ConfirmationProps = {
  /** pending: 묻는 중(카드) · accepted / rejected: 답한 뒤 한 줄로 접힘 */
  state?: 'pending' | 'accepted' | 'rejected';
  /** 머리 아이콘. 기본 Sparkles */
  icon?: ReactNode;
  /** 예: 이 조건으로 일정을 짤까요? */
  title: string;
  description?: ReactNode;
  /** 확인할 내용 목록 (조건 요약 등) */
  items?: ConfirmationItem[];
  confirmLabel?: string;
  denyLabel?: string;
  onConfirm?: () => void;
  /** 없으면 거절(바꾸기) 버튼을 그리지 않고 확인 버튼만 둡니다 */
  onDeny?: () => void;
  /** 확인 버튼을 누른 뒤 접힌 줄 문구 */
  acceptedText?: string;
  /** 거절(바꾸기) 버튼을 누른 뒤 접힌 줄 문구 */
  rejectedText?: string;
  disabled?: boolean;
  className?: string;
};

/**
 * AI가 다음 단계로 넘어가기 전에 "이대로 할까요?"를 묻는 확인 카드 (shadcn AI Elements Confirmation 구조).
 * 머리(아이콘·제목·설명) + 확인할 내용 목록 + [바꾸기][진행] 버튼(onDeny가 없으면 [진행]만). 답하면 한 줄 기록으로 접힙니다.
 */
export function Confirmation({
  state = 'pending',
  icon = <Sparkles />,
  title,
  description,
  items,
  confirmLabel = '이대로 진행',
  denyLabel = '바꾸기',
  onConfirm,
  onDeny,
  acceptedText = '이대로 진행해요',
  rejectedText = '바꾸기로 했어요',
  disabled,
  className,
}: ConfirmationProps) {
  if (state !== 'pending') {
    const accepted = state === 'accepted';
    return (
      <div role="status" className={cn('flex items-center gap-2 text-label text-fg-secondary', className)}>
        {accepted ? <CircleCheck className="size-4 text-success" /> : <PencilLine className="size-4 text-fg-tertiary" />}
        {accepted ? acceptedText : rejectedText}
      </div>
    );
  }

  return (
    <section
      aria-label={title}
      className={cn('overflow-hidden rounded-xl border border-line-subtle bg-surface shadow-sm', 'motion-safe:animate-[plavel-rise_250ms_ease-out]', className)}
    >
      <header className="flex items-start gap-3 p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-fg [&_svg]:size-5">
          {icon}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5 pt-0.5">
          <h3 className="text-body-strong text-fg">{title}</h3>
          {description ? <p className="text-secondary text-fg-secondary">{description}</p> : null}
        </div>
      </header>

      {items?.length ? (
        <dl className="mx-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 rounded-lg bg-surface-sunken px-4 py-3">
          {items.map((it) => (
            <div key={it.label} className="col-span-2 grid grid-cols-subgrid items-center">
              <dt className="flex items-center gap-2 text-label text-fg-tertiary [&_svg]:size-4">
                {it.icon}
                {it.label}
              </dt>
              <dd className={cn('flex min-w-0 items-center gap-1.5 text-label', it.value ? 'text-fg' : 'text-fg-placeholder')}>
                <span className="truncate">{it.value ?? '미정'}</span>
                {it.isDefault ? (
                  <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.5 text-caption text-fg-tertiary">기본값</span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <footer className={cn('grid gap-2 p-4 sm:flex sm:justify-end', onDeny ? 'grid-cols-2' : 'grid-cols-1')}>
        {onDeny ? (
          <Button variant="outline" size="sm" onClick={onDeny} disabled={disabled}>
            {denyLabel}
          </Button>
        ) : null}
        <Button size="sm" onClick={onConfirm} disabled={disabled}>
          {confirmLabel}
        </Button>
      </footer>
    </section>
  );
}
