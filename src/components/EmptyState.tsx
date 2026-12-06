import type { ReactNode } from 'react';
import { Illustration } from './Illustration';
import type { IllustrationId } from '../assets/illustrations/registry';
import { cn } from '@/lib/utils';

export type EmptyStateProps = {
  /** 일러스트 목록의 이름 (자리표시도 같은 크기로 보임) */
  illustration?: IllustrationId;
  title: string;
  description?: string;
  /** 보통 주 버튼 하나 */
  action?: ReactNode;
  className?: string;
};

/** 빈 화면: 내 여행이 없을 때, 검색 결과가 없을 때. 3D 일러스트 + 한 줄 설명 + 행동 하나. */
export function EmptyState({ illustration, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('mx-auto flex max-w-sm flex-col items-center gap-3 px-5 py-10 text-center', className)}>
      {illustration ? <Illustration name={illustration} className="mb-2" /> : null}
      <h3 className="text-title text-fg">{title}</h3>
      {description ? <p className="text-body text-fg-secondary">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
