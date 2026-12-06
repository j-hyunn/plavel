import { MessageSquareText } from 'lucide-react';
import { cn } from './cn';

export type EditRequestBarProps = {
  /** 남은 수정 횟수. null이면 무제한 */
  remaining: number | null;
  /** 이 여행의 전체 수정 횟수. 예: 5 */
  total?: number;
  onRequest?: () => void;
  /** 다 썼을 때 위 단계로 올리기 */
  onUpgrade?: () => void;
  className?: string;
};

/** 결과 화면 아래에 늘 붙어 있는 "AI에게 수정 요청" 바. 남은 수정 횟수를 항상 보여 줍니다. */
export function EditRequestBar({ remaining, total, onRequest, onUpgrade, className }: EditRequestBarProps) {
  const out = remaining === 0;
  return (
    <div className={cn('flex items-center gap-3 rounded-full border border-line-subtle bg-surface-raised p-1.5 pl-5 shadow-lg', className)}>
      <span className="min-w-0 flex-1 truncate text-label text-fg-secondary">
        {remaining == null ? '수정 무제한' : out ? '수정 횟수를 다 썼어요' : (
          <>수정 <b className="font-semibold text-fg">{remaining}회</b>{total ? ` / ${total}회` : ''} 남음</>
        )}
      </span>
      <button
        type="button"
        onClick={out ? onUpgrade : onRequest}
        className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-primary px-5 text-label font-semibold text-on-primary transition-[background-color,transform] duration-150 hover:bg-primary-hover active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <MessageSquareText size={18} />
        {out ? '횟수 늘리기' : 'AI에게 수정 요청'}
      </button>
    </div>
  );
}
