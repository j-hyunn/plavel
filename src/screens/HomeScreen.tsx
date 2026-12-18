import { CalendarDays, Map, Wallet } from 'lucide-react';
import { KakaoLoginButton } from '@/components/KakaoLoginButton';
import { LegalFooter } from '@/components/LegalFooter';
import { Notice } from '@/components/Notice';
import { signInWithKakao } from '@/app/auth/actions';

const FEATURES = [
  { Icon: Map, text: '지도 동선' },
  { Icon: CalendarDays, text: '날짜별 일정' },
  { Icon: Wallet, text: '예산표와 예약 링크' },
];

/** 로그인 전 첫 화면: 소개와 카카오 로그인. 로그인하면 홈(`/`)이 곧 새 여행 대화(AppShell)라서 여기는 로그인 전에만 보입니다. */
export function HomeScreen({ loginConfigured, notConfiguredNotice }: { loginConfigured: boolean; notConfiguredNotice: boolean }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-content flex-col px-5 pt-10 pb-8">
      <header className="flex items-center justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/plavel-logo.png" alt="Plavel" className="h-8 w-auto" />
      </header>

      <section className="flex flex-1 flex-col justify-center gap-8">
        <div className="flex flex-col gap-3">
          <h1 className="text-large-title">
            말로 이야기하면
            <br />
            여행이 한 번에 짜여요
          </h1>
          <p className="text-body text-fg-secondary">원하는 걸 편하게 말해 주세요. 지도 동선, 날짜별 일정, 예산표, 예약 링크까지 함께 만들어 드려요.</p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {FEATURES.map(({ Icon, text }) => (
            <li key={text} className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-label text-primary-soft-fg">
              <Icon size={16} />
              {text}
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-3">
          {!loginConfigured || notConfiguredNotice ? (
            <Notice kind="warning" title="로그인 준비 중">
              서버 연결 값이 아직 없어요. 환경 변수를 넣으면 카카오 로그인이 켜져요.
            </Notice>
          ) : null}
          <form action={signInWithKakao}>
            <input type="hidden" name="next" value="/" />
            <KakaoLoginButton type="submit" disabled={!loginConfigured} className="disabled:cursor-default disabled:opacity-50" />
          </form>
          <p className="text-center text-caption text-fg-tertiary">닉네임과 프로필 사진만 받아요. 이메일은 받지 않아요.</p>
        </div>
      </section>
      <LegalFooter className="mt-auto pt-10" />
    </main>
  );
}
