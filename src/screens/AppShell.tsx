'use client';

import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PanelLeft, SquarePen } from 'lucide-react';
import { AppSidebar } from '@/components/AppSidebar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { toast } from '@/components/ui/sonner';
import type { MeResponse, TripListResponse, TripSummary } from '@/lib/types';
import { cn } from '@/lib/utils';
import { DESKTOP_QUERY, isDesktop } from '@/lib/layout';

type AppNav = {
  /** 카카오 닉네임(새 여행 첫 화면 인사). 아직 못 받았으면 null */
  nickname: string | null;
  /** 데스크톱 사이드바가 펼쳐져 있는지 */
  desktopOpen: boolean;
  toggleDesktop: () => void;
  openMobile: () => void;
  startNewTrip: () => void;
  /** 여행을 지운 뒤(대화 화면의 메뉴에서 지워도) 목록에서 빼고, 열린 여행이면 새 여행으로 */
  afterDelete: (id: string) => void;
  /** 결과 화면(일정·지도)이 열렸는지. 열리면 데스크톱 사이드바를 잠시 접어 지도 자리를 넓힘 */
  setResultOpen: (open: boolean) => void;
  /** 내 여행 목록을 다시 받음(대화 중 여행이 저장돼 제목·날짜가 바뀌었을 때) */
  refreshTrips: () => void;
};

const NavContext = createContext<AppNav | null>(null);

/** AppShell 안에서만 값이 있음(공유 보기 등 밖에서는 null) */
export function useAppNav() {
  return useContext(NavContext);
}

const COLLAPSED_KEY = 'plavel.nav.collapsed';

/**
 * 로그인한 사람의 화면 틀: 왼쪽 사이드바(새 여행·내 여행) + 오른쪽 대화(PlanChat).
 * 홈(`/`)이 곧 새 여행 대화이고, 지난 여행은 사이드바에서 `/plan?trip=<ID>`로 엽니다.
 * - 데스크톱(`lg`: 폭 800·높이 480 이상, 펼친 폴더블 포함): 사이드바가 왼쪽에 떠 있음(`w-nav`, 가장자리 8 띄운 둥근 카드). 상단 바 버튼·⌘B로 접고 펼치며(기기에 기억), 접힐 땐 왼쪽으로 미끄러져 나감. 결과 화면이 열리면 잠시 접힘.
 * - 모바일: 상단 바 왼쪽 사이드바 버튼(NavButton)으로 왼쪽 시트를 엶.
 * home: 홈 화면이면 "새 여행"을 눌러도 같은 주소라서, 대화를 다시 그려 새로 시작함.
 */
export function AppShell({ home, children }: { home: boolean; children: ReactNode }) {
  const router = useRouter();
  const currentId = useSearchParams().get('trip');
  const [trips, setTrips] = useState<TripSummary[] | null | 'failed'>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [resultOpen, setResultOpenState] = useState(false);
  // 결과가 열려 접힌 동안 사람이 직접 펼친 경우
  const [peek, setPeek] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [newKey, setNewKey] = useState(0);
  const [toDelete, setToDelete] = useState<TripSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(COLLAPSED_KEY) === '1');
    fetch('/api/me')
      .then(async (res) => (res.ok ? ((await res.json()) as MeResponse) : Promise.reject(new Error(String(res.status)))))
      .then(setMe)
      .catch(() => setMe({ signedIn: false, profile: null }));
    // 데스크톱 폭이 되면 모바일 시트는 닫음
    const mq = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => mq.matches && setMobileOpen(false);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // ⌘B / Ctrl+B: 데스크톱은 사이드바 접기·펼치기, 모바일은 시트 열고 닫기(shadcn Sidebar와 같은 단축키)
  const toggleRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'b' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      if (isDesktop()) toggleRef.current();
      else setMobileOpen((o) => !o);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 목록 받기. 늦게 온 옛 응답이 새 목록을 덮지 않게 마지막 요청만 반영
  const listSeq = useRef(0);
  const refreshTrips = useCallback(() => {
    const seq = ++listSeq.current;
    fetch('/api/trips')
      .then(async (res) => (res.ok ? ((await res.json()) as TripListResponse) : Promise.reject(new Error(String(res.status)))))
      .then((data) => seq === listSeq.current && setTrips(data.trips))
      .catch(() => seq === listSeq.current && setTrips((t) => (Array.isArray(t) ? t : 'failed')));
  }, []);

  // 열린 여행이 바뀌면(새 대화의 첫 차례에 여행이 생겨 주소에 ID가 붙을 때도) 목록을 다시 받음
  useEffect(() => refreshTrips(), [currentId, refreshTrips]);

  const startNewTrip = useCallback(() => {
    setMobileOpen(false);
    if (home) {
      // 같은 화면: 대화만 새로 그리고, 일정이 저장돼 바뀌었던 주소를 홈으로 되돌림
      setNewKey((k) => k + 1);
      window.history.replaceState(null, '', '/');
    } else {
      router.push('/');
    }
  }, [home, router]);

  const afterDelete = useCallback(
    (id: string) => {
      setTrips((t) => (Array.isArray(t) ? t.filter((x) => x.id !== id) : t));
      if (id === currentId) startNewTrip();
    },
    [currentId, startNewTrip],
  );

  // 값이 바뀔 때만 사람이 펼친 상태(peek)를 되돌림. 함수는 늘 같아서 대화 화면 effect가 다시 돌지 않음
  const setResultOpen = useCallback((open: boolean) => {
    setResultOpenState((prev) => {
      if (prev !== open) setPeek(false);
      return open;
    });
  }, []);

  const desktopOpen = resultOpen ? peek : !collapsed;
  const nav = useMemo<AppNav>(
    () => ({
      nickname: me?.signedIn ? (me.profile?.nickname ?? null) : null,
      desktopOpen,
      toggleDesktop: () => {
        if (resultOpen) return setPeek(!desktopOpen);
        const next = !collapsed;
        setCollapsed(next);
        window.localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
      },
      openMobile: () => setMobileOpen(true),
      startNewTrip,
      afterDelete,
      setResultOpen,
      refreshTrips,
    }),
    [me, desktopOpen, resultOpen, collapsed, startNewTrip, afterDelete, setResultOpen, refreshTrips],
  );
  useEffect(() => {
    toggleRef.current = nav.toggleDesktop;
  }, [nav]);

  function openTrip(id: string) {
    setMobileOpen(false);
    if (id !== currentId) router.push(`/plan?trip=${id}`);
  }

  async function deleteTrip() {
    if (!toDelete || deleting) return;
    setDeleting(true);
    const res = await fetch(`/api/trips/${toDelete.id}`, { method: 'DELETE' }).catch(() => null);
    setDeleting(false);
    // 이미 지운 여행(404)도 지운 것으로 봄
    if (res?.ok || res?.status === 404) {
      toast('여행을 지웠어요.');
      afterDelete(toDelete.id);
      setToDelete(null);
      return;
    }
    toast('여행을 지우지 못했어요. 다시 시도해 주세요.');
  }

  async function signOut() {
    const res = await fetch('/api/auth/signout', { method: 'POST' }).catch(() => null);
    if (res?.ok) return window.location.assign('/');
    toast('로그아웃하지 못했어요. 다시 시도해 주세요.');
  }

  const profile = me?.signedIn ? { nickname: me.profile?.nickname ?? '여행자', image: me.profile?.avatarUrl } : null;
  const sidebar = (mobile: boolean) => (
    <AppSidebar
      trips={trips}
      currentId={currentId}
      profile={profile}
      onNew={startNewTrip}
      onOpen={openTrip}
      onDelete={setToDelete}
      onSignOut={() => void signOut()}
      onClose={mobile ? () => setMobileOpen(false) : undefined}
    />
  );

  return (
    <NavContext.Provider value={nav}>
      <div className="flex h-dvh overflow-clip bg-bg">
        {/* shadcn Sidebar(floating·offcanvas)처럼: 자리(폭)가 줄어드는 동안 카드는 왼쪽 화면 밖으로 미끄러져 나감 */}
        {/* 칸 폭은 마우스 기기에서만 애니메이션. 펼친 폴더블(터치)은 폭을 한 번에 바꾸고 카드만 미끄러짐:
            폭 애니메이션은 대화·결과·지도를 매 프레임 다시 배치·칠해서(접고 펼 때 배치 32번·칠하기 333번 → 2번·26번) 폰 칩에선 버벅임 */}
        <aside
          inert={!desktopOpen}
          aria-hidden={!desktopOpen}
          className={cn(
            'relative shrink-0 transition-[width] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none pointer-coarse:transition-none max-lg:hidden',
            desktopOpen ? 'w-nav' : 'w-0',
          )}
        >
          <div
            className={cn(
              'absolute inset-y-0 left-0 z-10 w-nav py-2 pl-2 transition-transform duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none',
              !desktopOpen && '-translate-x-full',
            )}
          >
            <div className="h-full overflow-hidden rounded-xl border border-line-subtle shadow-md">{sidebar(false)}</div>
          </div>
        </aside>
        <div className="relative min-w-0 flex-1">
          <Fragment key={newKey}>{children}</Fragment>
        </div>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent>
          <SheetTitle className="sr-only">메뉴</SheetTitle>
          <SheetDescription className="sr-only">새 여행을 시작하거나 지난 여행을 열어요.</SheetDescription>
          {sidebar(true)}
        </SheetContent>
      </Sheet>

      <Dialog open={toDelete != null} onOpenChange={(open) => !open && !deleting && setToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>이 여행을 지울까요?</DialogTitle>
            <DialogDescription>
              {toDelete?.title ? `${toDelete.title}의 ` : ''}대화와 일정이 모두 지워지고 되돌릴 수 없어요.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={deleting}>
                그만두기
              </Button>
            </DialogClose>
            <Button variant="destructive" disabled={deleting} onClick={() => void deleteTrip()}>
              지우기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </NavContext.Provider>
  );
}

/**
 * 상단 바 왼쪽에 두는 사이드바 버튼(늘 같은 자리). 모바일은 시트 열기, 데스크톱은 접기·펼치기, 접혔을 땐 옆에 새 여행.
 * AppShell 밖이면 아무것도 그리지 않음.
 */
export function NavButton() {
  const nav = useAppNav();
  if (!nav) return null;
  return (
    <>
      {/* shadcn SidebarTrigger처럼 같은 자리 버튼 하나: 모바일은 시트 열기, 데스크톱은 접기·펼치기 */}
      <Button variant="ghost" size="icon" aria-label="메뉴 열기" className="lg:hidden" onClick={nav.openMobile}>
        <PanelLeft />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={nav.desktopOpen ? '사이드바 접기' : '사이드바 펼치기'}
        aria-expanded={nav.desktopOpen}
        title={`${nav.desktopOpen ? '사이드바 접기' : '사이드바 펼치기'} (⌘B)`}
        className="max-lg:hidden"
        onClick={nav.toggleDesktop}
      >
        <PanelLeft />
      </Button>
      {nav.desktopOpen ? null : (
        <Button variant="ghost" size="icon" aria-label="새 여행" className="max-lg:hidden" onClick={nav.startNewTrip}>
          <SquarePen />
        </Button>
      )}
    </>
  );
}
