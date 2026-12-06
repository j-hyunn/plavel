'use client';

import { CircleHelp, LogOut, Receipt, Sparkles, Luggage } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from './ui/dropdown-menu';

export type ProfileMenuProps = {
  /** 카카오 닉네임 */
  nickname: string;
  /** 카카오 프로필 사진 (없으면 첫 글자) */
  image?: string;
  /** 예: 이번 달 무료 여행 1개 남음 */
  freeTripsLabel?: string;
  onSelect?: (item: 'trips' | 'taste' | 'payments' | 'help' | 'logout') => void;
};

/** 상단 바 오른쪽 프로필 메뉴. 내 여행, 내 취향, 결제 내역, 로그아웃. */
export function ProfileMenu({ nickname, image, freeTripsLabel, onSelect }: ProfileMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${nickname} 메뉴`}
        className="cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <Avatar>
          {image ? <AvatarImage src={image} alt="" /> : null}
          <AvatarFallback>{nickname.slice(0, 1)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          <span className="block text-label font-semibold text-fg">{nickname}</span>
          {freeTripsLabel ? <span className="block">{freeTripsLabel}</span> : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onSelect?.('trips')}><Luggage />내 여행</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onSelect?.('taste')}><Sparkles />내 취향</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onSelect?.('payments')}><Receipt />결제 내역</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onSelect?.('help')}><CircleHelp />도움말</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => onSelect?.('logout')}><LogOut />로그아웃</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
