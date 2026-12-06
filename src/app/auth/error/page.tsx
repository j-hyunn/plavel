import Link from 'next/link';
import { Notice } from '@/components/Notice';

export const metadata = { title: '로그인 오류' };

export default function AuthErrorPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-content flex-col justify-center gap-6 px-5">
      <Notice kind="warning" title="로그인하지 못했어요">
        카카오 로그인 중에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.
      </Notice>
      <Link href="/" className="text-label text-link underline">
        처음으로 돌아가기
      </Link>
    </main>
  );
}
