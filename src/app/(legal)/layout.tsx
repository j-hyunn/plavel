import type { ReactNode } from 'react';
import Link from 'next/link';
import { LegalFooter } from '@/components/LegalFooter';

/** 개인정보처리방침·이용약관. 로그인 없이 열리는 정적 문서(4.6a 임시 게시, 전문가 확인 뒤 7.6에서 바꿔 게시). */
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-content flex-col px-5 pt-8 pb-8">
      <header>
        <Link href="/" aria-label="Plavel 첫 화면">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/plavel-logo.png" alt="Plavel" className="h-8 w-auto" />
        </Link>
      </header>
      <main className="mt-8 flex-1">{children}</main>
      <LegalFooter className="mt-12" />
    </div>
  );
}
