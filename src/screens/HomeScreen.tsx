'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, Map, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { KakaoLoginButton } from '@/components/KakaoLoginButton';
import { LegalFooter } from '@/components/LegalFooter';
import { Notice } from '@/components/Notice';
import { toast } from '@/components/ui/sonner';
import { signInWithKakao } from '@/app/auth/actions';
import type { MeResponse } from '@/lib/types';

const FEATURES = [
  { Icon: Map, text: '지도 동선' },
  { Icon: CalendarDays, text: '날짜별 일정' },
  { Icon: Wallet, text: '예산표와 예약 링크' },
];

/** 첫 화면. 로그인 여부와 프로필은 GET /api/me로 받습니다. */
export function HomeScreen({ loginConfigured, notConfiguredNotice }: { loginConfigured: boolean; notConfiguredNotice: boolean }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/me')
      .then(async (res) => (res.ok ? ((await res.json()) as MeResponse) : Promise.reject(new Error(String(res.status)))))
      .then((data) => alive && setMe(data))
      .catch(() => {
        if (!alive) return;
        setMe({ signedIn: false, profile: null });
        toast('로그인 정보를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.');
      });
    return () => {
      alive = false;
    };
  }, []);

  async function signOut() {
    setSigningOut(true);
    const res = await fetch('/api/auth/signout', { method: 'POST' }).catch(() => null);
    if (res?.ok) {
      window.location.assign('/');
      return;
    }
    setSigningOut(false);
    toast('로그아웃하지 못했어요. 다시 시도해 주세요.');
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-content flex-col px-5 pt-10 pb-8">
      <header className="flex items-center justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/plavel-logo.png" alt="Plavel" className="h-8 w-auto" />
        {me?.signedIn ? (
          <Button type="button" variant="ghost" size="sm" onClick={signOut} disabled={signingOut}>
            로그아웃
          </Button>
        ) : null}
      </header>

      {me === null ? (
        <section className="mt-10 flex flex-col gap-6" aria-busy>
          <div className="flex items-center gap-3">
            <Skeleton className="size-12 rounded-full" />
            <Skeleton className="h-8 w-48" />
          </div>
          <Skeleton className="h-20 w-full" />
        </section>
      ) : me.signedIn ? (
        <section className="mt-10 flex flex-col gap-6">
          <div className="flex items-center gap-3">
            {me.profile?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.profile.avatarUrl} alt="" className="size-12 rounded-full bg-surface-sunken object-cover" />
            ) : null}
            <h1 className="text-large-title">{me.profile?.nickname ?? '여행자'}님, 반가워요</h1>
          </div>
          <Notice title="아직 만든 여행이 없어요">어디로, 언제, 누구와 가는지 말해 주면 빠진 것만 짧게 여쭤볼게요.</Notice>
          <Button asChild size="lg">
            <Link href="/plan">새 여행 시작</Link>
          </Button>
        </section>
      ) : (
        <section className="flex flex-1 flex-col justify-center gap-8">
          <div className="flex flex-col gap-3">
            <h1 className="text-large-title">
              말로 이야기하면
              <br />
              여행이 한 번에 짜여요
            </h1>
            <p className="text-body text-fg-secondary">
              원하는 걸 편하게 말해 주세요. 지도 동선, 날짜별 일정, 예산표, 예약 링크까지 함께 만들어 드려요.
            </p>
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
      )}
      <LegalFooter className="mt-auto pt-10" />
    </main>
  );
}
