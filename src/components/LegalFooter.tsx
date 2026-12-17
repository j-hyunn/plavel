import Link from 'next/link';
import { cn } from './cn';

/**
 * 화면 바닥의 개인정보처리방침·이용약관 링크. 개인정보처리방침은 법상 다른 고지와 구분되게 굵게 둡니다.
 * 유튜브 API 심사(4.7)에서 첫 화면 바닥 링크와 캡처를 봅니다.
 */
export function LegalFooter({ className }: { className?: string }) {
  return (
    <footer className={cn('flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-caption text-fg-tertiary', className)}>
      <Link href="/privacy" className="font-bold text-fg-secondary hover:underline">
        개인정보처리방침
      </Link>
      <span aria-hidden>·</span>
      <Link href="/terms" className="hover:underline">
        이용약관
      </Link>
      <span aria-hidden>·</span>
      <span>© 2026 Plavel</span>
    </footer>
  );
}
