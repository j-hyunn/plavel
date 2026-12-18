'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { SidePanel } from './SidePanel';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

export type TripLayoutProps = {
  /** 상단 바 왼쪽(사이드바 버튼 등) */
  header: ReactNode;
  /** 상단 바 가운데 제목. 예: "도쿄 여행" */
  title?: ReactNode;
  /** 상단 바 오른쪽(공유·프로필 등) */
  actions?: ReactNode;
  /** 상단 바 제목 줄 바로 아래(조건 요약 바). 상단 바와 함께 블러·그라데이션 안에 겹쳐 뜸 */
  subheader?: ReactNode;
  /**
   * 대화 영역 전체(말풍선·입력창). 높이를 꽉 채우는 세로 칸으로 넣음.
   * 상단 바가 위에 겹쳐 뜨므로 스크롤 칸 맨 위를 `pt-(--top-bar)`(상단 바 실제 높이)만큼 비워 둠
   */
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
  /** 장소 상세 내용. 있으면 데스크톱 지도 위 사이드 패널로 열림(모바일은 결과 목록이 고른 일정 카드 안에 직접 펼침) */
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
  header, title, actions, subheader, chat, result, resultTitle = '일정', open, onOpenChange, map, detail, onCloseDetail, editBar, className,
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

  // 상단 바(제목 줄 + 조건 요약 바) 실제 높이를 --top-bar로 알려 대화가 그만큼 띄워 시작하게 함
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = barRef.current;
    const root = rootRef.current;
    if (!bar || !root) return;
    const set = () => root.style.setProperty('--top-bar', `${bar.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={rootRef} className={cn('relative flex h-dvh flex-col overflow-clip bg-bg text-fg [--top-bar:var(--header-height)]', className)}>
      {/* 상단 바: 대화 위에 겹쳐 뜨고, 배경색 없이 블러 + 화면 배경 그라데이션으로 아래 대화가 자연스럽게 가려짐.
          데스크톱에서 결과가 열리면 대화 칸 폭만큼만 */}
      <div
        ref={barRef}
        className={cn(
          'absolute top-0 left-0 z-20 w-full',
          'transition-[width] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none',
          shown && 'lg:w-chat-panel',
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -bottom-6 -z-10 bg-linear-to-b from-bg from-50% to-transparent backdrop-blur-md [mask-image:linear-gradient(to_bottom,black_60%,transparent)]"
        />
        <header className="grid h-header grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 lg:px-5">
          <div className="flex min-w-0 items-center gap-1">{header}</div>
          <div className="min-w-0 max-w-[50vw] truncate text-center lg:max-w-80">{title}</div>
          <div className="flex min-w-0 items-center justify-end gap-1">{actions}</div>
        </header>
        {subheader ? <div className="mx-auto -mt-2.5 max-w-content px-2">{subheader}</div> : null}
      </div>

      <div className="relative flex min-h-0 flex-1">
        {/* 대화: 결과가 열리면 데스크톱에서 왼쪽 420으로 줄어듦 */}
        <div
          className={cn(
            'min-h-0 min-w-0 transition-[width] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none',
            shown ? 'w-full lg:w-chat-panel lg:border-r lg:border-line-subtle' : 'w-full',
          )}
        >
          <div className="mx-auto h-full max-w-content">{chat}</div>
        </div>
      </div>

      {/* 결과 화면: 오른쪽에서 밀려 나옴. 모바일은 화면 전체, 데스크톱은 대화 오른쪽(위아래 꽉) */}
      {result != null ? (
        <section
          aria-label={resultTitle}
          inert={!shown}
          className={cn(
            // visibility도 함께 넘겨서 닫히는 동안엔 보이고, 다 닫히면 그림자까지 숨김
            'absolute inset-0 z-30 flex flex-col bg-bg transition-[translate,visibility] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none',
            'lg:left-(--chat-panel-width) lg:z-10',
            shown ? 'visible translate-x-0' : 'pointer-events-none invisible translate-x-full',
          )}
        >
          {/* 제목 줄 없이: 지도 위에 뜬 버튼 하나(모바일 왼쪽 위 뒤로 가기, 데스크톱 오른쪽 위 닫기) */}
          <TripResultPane map={map} result={result} detail={detail} onCloseDetail={onCloseDetail} editBar={editBar} onClose={close} />
        </section>
      ) : null}
    </div>
  );
}

export type TripResultPaneProps = Pick<TripLayoutProps, 'map' | 'detail' | 'onCloseDetail' | 'editBar'> & {
  result: ReactNode;
  /** 있으면 지도 위에 뜬 버튼: 모바일은 왼쪽 위 뒤로 가기(화살표), 데스크톱은 오른쪽 위 닫기(X, 장소 상세 패널은 그 아래로) */
  onClose?: () => void;
};

/**
 * 결과 칸 안쪽: 지도 + 결과 목록 + 장소 상세. 모바일은 위 지도(화면 높이의 2/5) + 아래 시트, 데스크톱은 목록 | 넓은 지도.
 * TripLayout(대화 옆에서 밀려 나옴)과 SharedTripLayout(공유 보기, 늘 펼침)이 같이 씁니다.
 */
export function TripResultPane({ map, result, detail, onCloseDetail, editBar, onClose }: TripResultPaneProps) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* 지도: 모바일은 위(화면 높이의 2/5), 데스크톱은 오른쪽 */}
      <div className="relative shrink-0 basis-2/5 lg:order-last lg:min-w-0 lg:flex-1 lg:basis-auto">
        {map}
        {onClose ? (
          <Button variant="outline" size="icon" onClick={onClose} className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-20 rounded-full border-line-subtle bg-surface-raised shadow-md lg:top-3 lg:right-3 lg:left-auto">
            <ArrowLeft className="lg:hidden" />
            <X className="max-lg:hidden" />
            <span className="sr-only lg:hidden">대화로 돌아가기</span>
            <span className="sr-only max-lg:hidden">일정 닫기</span>
          </Button>
        ) : null}
        {detail ? (
          <SidePanel onClose={onCloseDetail} className={cn('absolute right-3 z-10 overflow-y-auto max-lg:hidden', onClose ? 'top-16 max-h-[calc(100%-4.75rem)]' : 'top-3 max-h-[calc(100%-1.5rem)]')}>
            {detail}
          </SidePanel>
        ) : null}
      </div>
      {/* 결과 목록: 모바일은 지도 위로 살짝 겹친 시트, 데스크톱은 가운데 칸 */}
      <div className="relative -mt-5 min-h-0 flex-1 overflow-y-auto rounded-t-xl bg-bg shadow-lg lg:mt-0 lg:w-side-panel lg:flex-none lg:rounded-none lg:border-r lg:border-line-subtle lg:shadow-none">
        <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-line lg:hidden" aria-hidden />
        <div className={cn('mx-auto max-w-content px-5 pt-4 lg:pt-5', editBar ? 'pb-28 lg:pb-8' : 'pb-8')}>{result}</div>
      </div>
      {editBar ? (
        <>
          {/* 바 뒤 목록은 색을 더하지 않고 블러 + 바탕색 그라데이션으로 자연스럽게 가림(상단 바와 같은 처리, 위로 갈수록 투명) */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-28 bg-linear-to-t from-bg from-40% to-transparent backdrop-blur-md [mask-image:linear-gradient(to_top,black_55%,transparent)] lg:hidden"
            aria-hidden
          />
          <div className="absolute inset-x-4 bottom-4 z-10 mx-auto max-w-content lg:hidden">{editBar}</div>
        </>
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
    <div className={cn('relative flex h-dvh flex-col overflow-clip bg-bg text-fg', className)}>
      <header className="flex h-header shrink-0 items-center gap-2 border-b border-line-subtle bg-surface px-3 lg:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2">{header}</div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>
      <TripResultPane {...pane} />
    </div>
  );
}
