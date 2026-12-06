import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { illustrations, type IllustrationId } from '../assets/illustrations/registry';

export type IllustrationProps = {
  /** 레지스트리(src/assets/illustrations/registry.ts)의 일러스트 이름 */
  name: IllustrationId;
  className?: string;
};

/**
 * 일러스트 자리. 그림 파일이 아직 없으면 같은 크기의 회색 자리표시를 보여 줍니다.
 * 교체는 registry.ts의 src 한 줄만 바꾸면 모든 화면에 반영돼요.
 */
export function Illustration({ name, className }: IllustrationProps) {
  const item = illustrations[name];
  const [w, h] = item.size;
  if (item.src) {
    return <img src={item.src} alt={item.alt} width={w} height={h} className={cn('h-auto max-w-full', className)} />;
  }
  return (
    <div
      role="img"
      aria-label={`${item.alt} (자리표시)`}
      style={{ aspectRatio: `${w} / ${h}`, width: w }}
      className={cn('flex max-w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line bg-surface-sunken p-3 text-center text-fg-tertiary', className)}
    >
      <ImageOff className="size-6" />
      <span className="text-caption font-semibold">{item.title}</span>
      <span className="text-caption">{w}×{h} · 준비 중</span>
    </div>
  );
}
