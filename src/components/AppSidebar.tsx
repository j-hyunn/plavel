'use client';

import Link from 'next/link';
import { Ellipsis, LogOut, PanelLeftClose, SquarePen, Trash2, X } from 'lucide-react';
import type { TripSummary } from '@/lib/types';
import { isPastTrip, tripDates } from '@/lib/trips/format';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu';
import { Skeleton } from './ui/skeleton';
import { cn } from '@/lib/utils';

export type AppSidebarProps = {
  /** 내 여행(최신순). null = 불러오는 중, 'failed' = 못 불러옴 */
  trips: TripSummary[] | null | 'failed';
  /** 지금 열린 여행(목록에서 강조) */
  currentId?: string | null;
  /** 카카오 닉네임·프로필 사진. 없으면 프로필 줄을 숨김 */
  profile?: { nickname: string; image?: string | null } | null;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (trip: TripSummary) => void;
  onSignOut: () => void;
  /** 사이드바 닫기. 데스크톱은 접기 아이콘, 모바일 시트는 X */
  onClose?: () => void;
  closeIcon?: 'collapse' | 'x';
  className?: string;
};

/**
 * 왼쪽 사이드바: 새 여행, 내 여행 목록(누르면 그 대화·일정을 다시 엶, 줄마다 지우기), 아래 프로필(로그아웃). 약관 링크는 새 여행 첫 화면 아래.
 * 데스크톱은 화면 왼쪽에 붙고(`w-nav`, 접을 수 있음), 모바일은 왼쪽 위 햄버거로 여는 시트 안에 그립니다(AppShell).
 */
export function AppSidebar({ trips, currentId, profile, onNew, onOpen, onDelete, onSignOut, onClose, closeIcon = 'collapse', className }: AppSidebarProps) {
  return (
    <nav aria-label="내 여행" className={cn('flex h-full w-full flex-col bg-surface', className)}>
      <div className="flex h-header shrink-0 items-center justify-between gap-2 pr-2 pl-5">
        <Link href="/" onClick={(e) => (e.preventDefault(), onNew())} aria-label="Plavel 새 여행" className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/plavel-logo.png" alt="Plavel" className="h-6 w-auto" />
        </Link>
        {onClose ? (
          <Button variant="ghost" size="icon" aria-label="사이드바 닫기" onClick={onClose}>
            {closeIcon === 'x' ? <X /> : <PanelLeftClose />}
          </Button>
        ) : null}
      </div>

      <div className="px-3">
        <Button variant="ghost" className="w-full justify-start px-3" onClick={onNew}>
          <SquarePen />새 여행
        </Button>
      </div>

      <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4">
        <h2 className="px-3 pb-2 text-caption text-fg-tertiary">내 여행</h2>
        <TripList trips={trips} currentId={currentId} onOpen={onOpen} onDelete={onDelete} />
      </div>

      <div className="flex shrink-0 flex-col gap-3 border-t border-line-subtle p-3">
        {profile ? (
          <DropdownMenu>
            <DropdownMenuTrigger className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-full px-2 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus">
              <Avatar className="size-8">
                {profile.image ? <AvatarImage src={profile.image} alt="" /> : null}
                <AvatarFallback>{profile.nickname.slice(0, 1)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1 truncate text-label text-fg">{profile.nickname}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-(--radix-dropdown-menu-trigger-width)">
              <DropdownMenuItem onSelect={onSignOut}>
                <LogOut />
                로그아웃
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </nav>
  );
}

function TripList({ trips, currentId, onOpen, onDelete }: Pick<AppSidebarProps, 'trips' | 'currentId' | 'onOpen' | 'onDelete'>) {
  if (trips === null) {
    return (
      <div className="flex flex-col gap-2 px-3" aria-busy>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-4/5" />
      </div>
    );
  }
  if (trips === 'failed') return <p className="px-3 text-secondary text-fg-tertiary">내 여행을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>;
  if (!trips.length) return <p className="px-3 text-secondary text-fg-tertiary">아직 만든 여행이 없어요. 일정이 나오면 여기에 모여요.</p>;
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  return (
    <ul className="flex flex-col gap-0.5">
      {trips.map((t) => {
        const current = t.id === currentId;
        return (
          <li key={t.id} className={cn('group relative flex items-center rounded-lg hover:bg-surface-hover', current && 'bg-surface-hover')}>
            <button
              type="button"
              aria-current={current ? 'page' : undefined}
              onClick={() => onOpen(t.id)}
              className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center rounded-lg py-2 pr-10 pl-3 text-left focus-visible:outline-2 focus-visible:outline-focus"
            >
              <span className={cn('truncate text-label', current ? 'font-semibold text-fg' : 'text-fg', isPastTrip(t, today) && !current && 'text-fg-secondary')}>{t.title}</span>
              <span className="truncate text-caption text-fg-tertiary">
                {tripDates(t.startDate, t.endDate)}
                {t.shared ? ' · 공유 중' : ''}
              </span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`${t.title} 메뉴`}
                className={cn(
                  'absolute right-1 inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-fg-secondary hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-focus',
                  // 마우스가 있는 기기에선 줄에 올렸을 때·열린 여행·메뉴가 열렸을 때만
                  'pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100 pointer-fine:data-[state=open]:opacity-100',
                  current && 'pointer-fine:opacity-100',
                )}
              >
                <Ellipsis className="size-4.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem variant="destructive" onSelect={() => onDelete(t)}>
                  <Trash2 />
                  여행 지우기
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}
