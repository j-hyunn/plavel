'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { SidePanel } from './SidePanel';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

export type TripLayoutProps = {
  /** 상단 바 왼쪽(뒤로 가기·제목 등) */
  header: ReactNode;
  /** 상단 바 오른쪽(공유·프로필 등) */
  actions?: ReactNode;
  /** 대화 영역 전체(조건 바·말풍선·입력창). 높이를 꽉 채우는 세로 칸으로 넣음 */
  chat: ReactNode;
  /** 결과 목록(일정·예산·예약 탭과 내용). 없으면 결과 화면을 열 수 없음 */
  result?: ReactNode;
  /** 결과 화면 위 제목. 예: "도쿄 여행 일정" */
  resultTitle?: string;
  /** 결과 화면이 열렸는지. 대화 속 일정 카드를 누르면 엶 */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 지도. 모바일은 결과 화면 위, 데스크톱은 오른쪽 넓게 */
  map?: ReactNode;
  /** 장소 상세 내용. 있으면 모바일은 바텀시트, 데스크톱은 지도 위 사이드 패널로 열림 */
  detail?: ReactNode;
  onCloseDetail?: () => void;
  /** 모바일 결과 화면 아래에 늘 붙는 "AI에게 수정 요청" 바(데스크톱은 왼쪽 대화 입력창이 대신함) */
  editBar?: ReactNode;
  className?: string;
};

/**
 * 여행 화면 배치(WBS 4.1, docs/design-system.md "웹 화면 배치"). 기준 1024px(`lg`).
 * 평소엔 대화만 보이고, 대화 속 일정 카드를 누르면 결과 화면이 오른쪽에서 밀려 나옵니다.
 * - 1024 미만: 결과 화면이 화면 전체를 덮음(다른 화면으로 넘어간 것처럼). 위 지도 + 아래 시트(탭 목록), 맨 아래 수정 요청 바.
 *   장소 상세는 바텀시트. 기기 뒤로 가기로 대화로 돌아옴.
 * - 1024 이상: 대화가 왼쪽 420(`w-chat-panel`)으로 줄고, 그 오른쪽에 결과 목록(`w-side-panel`) | 넓은 지도가 밀려 나옴.
 *   장소 상세는 지도 위 사이드 패널.
 * 대화는 한 번만 그려서(입력 중인 글·스크롤 유지) 결과가 열려도 그대로 둡니다.
 */
export function TripLayout({
  header, actions, chat, result, resultTitle = '일정', open, onOpenChange, map, detail, onCloseDetail, editBar, className,
}: TripLayoutProps) {
  const shown = open && result != null;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  // 열 때 방문 기록을 하나 쌓아서, 기기·브라우저 뒤로 가기가 대화를 떠나지 않고 결과 화면만 닫게 함.
  // 버튼 등으로 닫히면 쌓아 둔 기록을 되돌려서, 다음 뒤로 가기가 헛돌지 않게 함
  useEffect(() => {
    if (!shown) return;
    window.history.pushState({ ...window.history.state, tripResult: true }, '');
    const onPop = () => onOpenChangeRef.current(false);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (window.history.state?.tripResult) window.history.back();
    };
  }, [shown]);

  const close = () => onOpenChange(false);

  return (
    <div className={cn('relative flex h-dvh flex-col overflow-hidden bg-bg text-fg', className)}>
      <header className="flex h-header shrink-0 items-center gap-2 border-b border-line-subtle bg-surface px-3 lg:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2">{header}</div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* 대화: 결과가 열리면 데스크톱에서 왼쪽 420으로 줄어듦 */}
        <div
          className={cn(
            'min-h-0 min-w-0 transition-[width] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none',
            shown ? 'w-full lg:w-chat-panel lg:border-r lg:border-line-subtle lg:bg-surface' : 'w-full',
          )}
        >
          <div className="mx-auto h-full max-w-content">{chat}</div>
        </div>
      </div>

      {/* 결과 화면: 오른쪽에서 밀려 나옴. 모바일은 화면 전체, 데스크톱은 상단 바 아래 대화 오른쪽 */}
      {result != null ? (
        <section
          aria-label={resultTitle}
          inert={!shown}
          className={cn(
            // visibility도 함께 넘겨서 닫히는 동안엔 보이고, 다 닫히면 그림자까지 숨김
            'absolute inset-0 z-30 flex flex-col bg-bg transition-[translate,visibility] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none',
            'lg:top-header lg:left-(--chat-panel-width) lg:z-10',
            shown ? 'visible translate-x-0' : 'pointer-events-none invisible translate-x-full',
          )}
        >
          <div className="flex h-header shrink-0 items-center gap-1 border-b border-line-subtle bg-surface px-3 lg:h-12 lg:pr-3 lg:pl-5">
            <Button variant="ghost" size="icon" aria-label="대화로 돌아가기" onClick={close} className="lg:hidden">
              <ArrowLeft />
            </Button>
            <h2 className="min-w-0 flex-1 truncate text-subtitle">{resultTitle}</h2>
            <Button variant="ghost" size="icon-sm" aria-label="일정 닫기" onClick={close} className="max-lg:hidden">
              <X />
            </Button>
          </div>

          <TripResultPane map={map} result={result} detail={detail} onCloseDetail={onCloseDetail} editBar={editBar} />
        </section>
      ) : null}
    </div>
  );
}

export type TripResultPaneProps = Pick<TripLayoutProps, 'map' | 'detail' | 'onCloseDetail' | 'editBar'> & { result: ReactNode };

/**
 * 결과 칸 안쪽: 지도 + 결과 목록 + 장소 상세. 모바일은 위 지도(화면 높이의 2/5) + 아래 시트, 데스크톱은 목록 | 넓은 지도.
 * TripLayout(대화 옆에서 밀려 나옴)과 SharedTripLayout(공유 보기, 늘 펼침)이 같이 씁니다.
 */
export function TripResultPane({ map, result, detail, onCloseDetail, editBar }: TripResultPaneProps) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* 지도: 모바일은 위(화면 높이의 2/5), 데스크톱은 오른쪽 */}
      <div className="relative shrink-0 basis-2/5 lg:order-last lg:min-w-0 lg:flex-1 lg:basis-auto">
        {map}
        {detail ? (
          <SidePanel onClose={onCloseDetail} className="absolute top-3 right-3 z-10 max-h-[calc(100%-1.5rem)] overflow-y-auto max-lg:hidden">
            {detail}
          </SidePanel>
        ) : null}
      </div>
      {/* 결과 목록: 모바일은 지도 위로 살짝 겹친 시트, 데스크톱은 가운데 칸 */}
      <div className="relative -mt-5 min-h-0 flex-1 overflow-y-auto rounded-t-xl bg-bg shadow-lg lg:mt-0 lg:w-side-panel lg:flex-none lg:rounded-none lg:border-r lg:border-line-subtle lg:shadow-none">
        <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-line lg:hidden" aria-hidden />
        <div className={cn('mx-auto max-w-content px-5 pt-4 lg:pt-5', editBar ? 'pb-28 lg:pb-8' : 'pb-8')}>{result}</div>
      </div>
      {detail ? (
        <BottomSheet onClose={onCloseDetail} className="absolute inset-x-0 bottom-0 z-20 max-h-[70%] overflow-y-auto lg:hidden">
          {detail}
        </BottomSheet>
      ) : editBar ? (
        <div className="absolute inset-x-4 bottom-4 z-10 mx-auto max-w-content lg:hidden">{editBar}</div>
      ) : null}
    </div>
  );
}

export type SharedTripLayoutProps = TripResultPaneProps & {
  /** 상단 바 왼쪽(로고·제목) */
  header: ReactNode;
  /** 상단 바 오른쪽(데스크톱 "나도 여행 짜기" 등) */
  actions?: ReactNode;
};

/**
 * 공유받은 여행 보기(WBS 5.2) 배치. 대화 없이 결과 칸만 늘 펼쳐 둡니다(로그인 없이 보기 전용).
 * editBar 자리는 모바일 아래에 붙는 안내 바(예: "나도 대화로 여행 짜기")로 씁니다.
 */
export function SharedTripLayout({ header, actions, className, ...pane }: SharedTripLayoutProps & { className?: string }) {
  return (
    <div className={cn('relative flex h-dvh flex-col overflow-hidden bg-bg text-fg', className)}>
      <header className="flex h-header shrink-0 items-center gap-2 border-b border-line-subtle bg-surface px-3 lg:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2">{header}</div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>
      <TripResultPane {...pane} />
    </div>
  );
}
