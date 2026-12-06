import { CalendarDays, Map, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { KakaoLoginButton } from '@/components/KakaoLoginButton';
import { Notice } from '@/components/Notice';
import { signInWithKakao, signOut } from '@/app/auth/actions';
import { isSupabaseConfigured } from '@/lib/env';
import { isKakaoConfigured } from '@/lib/kakao';
import { createClient } from '@/lib/supabase/server';

type Profile = { nickname: string | null; avatar_url: string | null };

async function getProfile(): Promise<{ signedIn: boolean; profile: Profile | null }> {
  if (!isSupabaseConfigured()) return { signedIn: false, profile: null };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { signedIn: false, profile: null };
  const { data: profile } = await supabase.from('profiles').select('nickname, avatar_url').eq('id', userId).maybeSingle();
  return { signedIn: true, profile };
}

const FEATURES = [
  { Icon: Map, text: '지도 동선' },
  { Icon: CalendarDays, text: '날짜별 일정' },
  { Icon: Wallet, text: '예산표와 예약 링크' },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ login?: string }> }) {
  const { login } = await searchParams;
  const configured = isSupabaseConfigured() && isKakaoConfigured();
  const { signedIn, profile } = await getProfile();

  return (
    <main className="mx-auto flex min-h-dvh max-w-content flex-col px-5 pt-10 pb-8">
      <header className="flex items-center justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/plavel-logo.png" alt="Plavel" className="h-8 w-auto" />
        {signedIn ? (
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm">
              로그아웃
            </Button>
          </form>
        ) : null}
      </header>

      {signedIn ? (
        <section className="mt-10 flex flex-col gap-6">
          <div className="flex items-center gap-3">
            {profile?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatar_url} alt="" className="size-12 rounded-full bg-surface-sunken object-cover" />
            ) : null}
            <h1 className="text-large-title">{profile?.nickname ?? '여행자'}님, 반가워요</h1>
          </div>
          <Notice title="아직 만든 여행이 없어요">대화로 여행을 짜는 화면은 곧 열려요.</Notice>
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
            {!configured || login === 'not-configured' ? (
              <Notice kind="warning" title="로그인 준비 중">
                서버 연결 값이 아직 없어요. 환경 변수를 넣으면 카카오 로그인이 켜져요.
              </Notice>
            ) : null}
            <form action={signInWithKakao}>
              <input type="hidden" name="next" value="/" />
              <KakaoLoginButton type="submit" disabled={!configured} className="disabled:cursor-default disabled:opacity-50" />
            </form>
            <p className="text-center text-caption text-fg-tertiary">닉네임과 프로필 사진만 받아요. 이메일은 받지 않아요.</p>
          </div>
        </section>
      )}
    </main>
  );
}
