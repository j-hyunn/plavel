'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { ArrowLeft, X } from 'lucide-react';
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
  /** 모바일 결과 화면 아래에 늘 붙는 "AI에게 수정 요청" 바(데스크톱은 왼쪽 대화 입력창이 대신함) */
  editBar?: ReactNode;
  className?: string;
};

/**
 * 여행 화면 배치(WBS 4.1, docs/design-system.md "웹 화면 배치"). 기준 `lg`(폭 800 + 높이 480 이상, 펼친 폴더블 포함).
 * 평소엔 대화만 보이고, 대화 속 일정 카드를 누르면 결과 화면이 오른쪽에서 밀려 나옵니다.
 * - `lg` 미만: 결과 화면이 화면 전체를 덮음(다른 화면으로 넘어간 것처럼). 위 지도 + 아래 시트(탭 목록), 맨 아래 수정 요청 바.
 *   기기 뒤로 가기로 대화로 돌아옴.
 * - `lg` 이상: 대화가 왼쪽 420(`w-chat-panel`, 좁으면 화면의 45%)으로 줄고, 그 오른쪽에 떠 있는 카드 두 장(결과 목록 `w-side-panel` | 넓은 지도)이 밀려 나옴.
 *   장소 상세는 두 배치 모두 결과 목록의 일정 카드 안에서 펼침(PlaceCard `expanded`).
 * 대화는 한 번만 그려서(입력 중인 글·스크롤 유지) 결과가 열려도 그대로 둡니다.
 */
export function TripLayout({
  header, title, actions, subheader, chat, result, resultTitle = '일정', open, onOpenChange, map, editBar, className,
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
          'transition-[width] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none pointer-coarse:transition-none',
          shown && 'lg:w-chat-panel',
        )}
      >
        {/* 블러는 마우스 쓰는 데스크톱만: 폰·펼친 폴더블(터치)은 스크롤마다 화면 폭 블러를 다시 칠해 버벅여서 끄고, 대신 그라데이션을 더 길게 진하게 */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -bottom-6 -z-10 bg-linear-to-b from-bg from-70% to-transparent lg:pointer-fine:from-50% lg:pointer-fine:backdrop-blur-md [mask-image:linear-gradient(to_bottom,black_75%,transparent)] lg:pointer-fine:[mask-image:linear-gradient(to_bottom,black_60%,transparent)]"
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
            'min-h-0 min-w-0 transition-[width] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none pointer-coarse:transition-none',
            shown ? 'w-full lg:w-chat-panel' : 'w-full',
          )}
        >
          <div className="mx-auto h-full max-w-content">{chat}</div>
        </div>
      </div>

      {/* 결과 화면: 오른쪽에서 밀려 나옴. 모바일은 화면 전체, 데스크톱은 대화 오른쪽에 떠 있는 카드 두 장(목록·지도, 위·오른쪽·아래와 사이 8 띄움, 사이드바와 같은 모양) */}
      {result != null ? (
        <section
          aria-label={resultTitle}
          inert={!shown}
          className={cn(
            // visibility도 함께 넘겨서 닫히는 동안엔 보이고, 다 닫히면 그림자까지 숨김
            'absolute inset-0 z-30 flex flex-col bg-bg transition-[translate,visibility] duration-(--motion-normal) ease-(--ease-out) motion-reduce:transition-none',
            'lg:left-(--chat-panel-width) lg:z-10 lg:py-2 lg:pr-2',
            shown ? 'visible translate-x-0' : 'pointer-events-none invisible translate-x-full',
          )}
        >
          {/* 제목 줄 없이: 지도 위에 뜬 버튼 하나(모바일 왼쪽 위 뒤로 가기, 데스크톱 오른쪽 위 닫기) */}
          <TripResultPane floating map={map} result={result} editBar={editBar} onClose={close} />
        </section>
      ) : null}
    </div>
  );
}

export type TripResultPaneProps = Pick<TripLayoutProps, 'map' | 'editBar'> & {
  result: ReactNode;
  /** 있으면 지도 위에 뜬 버튼: 모바일은 왼쪽 위 뒤로 가기(화살표), 데스크톱은 오른쪽 위 닫기(X) */
  onClose?: () => void;
  /** 데스크톱에서 결과 목록과 지도를 각각 떠 있는 카드로(8 간격). 공유 보기는 화면에 붙은 채로 둠 */
  floating?: boolean;
};

/**
 * 결과 칸 안쪽: 지도 + 결과 목록(장소 상세는 목록의 일정 카드 안에서 펼침). 모바일은 위 지도(화면 높이의 2/5) + 아래 시트(가로로 눕힌 폰은 왼쪽 지도 | 오른쪽 목록), 데스크톱은 목록 | 넓은 지도(결과 칸이 52rem보다 좁으면 데스크톱도 위 지도 · 아래 목록).
 * TripLayout(대화 옆에서 밀려 나옴)과 SharedTripLayout(공유 보기, 늘 펼침)이 같이 씁니다.
 */
export function TripResultPane({ map, result, editBar, onClose, floating }: TripResultPaneProps) {
  // 데스크톱이라도 결과 칸이 좁으면(52rem 미만: 목록 400 + 지도가 나란히 들어가지 않음) 모바일처럼 위 지도 · 아래 목록.
  // 화면 폭이 아니라 결과 칸 폭(@container/pane)으로 가름. 나란히 놓는 클래스는 모두 `lg:@min-[52rem]/pane:`
  return (
    <div className="@container/pane relative flex min-h-0 flex-1">
      {/* --pane-bg: 결과 목록 바탕색. 목록 맨 위 붙는 탭(sticky)도 같은 색을 써서 떠 있는 카드(surface)에서 띠가 생기지 않게 함 */}
      {/* 가로로 눕힌 폰(landscape-phone)은 위아래가 너무 낮아서 왼쪽 지도 | 오른쪽 목록(수정 요청 바는 목록 칸 아래) */}
      <div className={cn('relative flex min-h-0 min-w-0 flex-1 flex-col [--pane-bg:var(--color-bg)] lg:@min-[52rem]/pane:flex-row landscape-phone:flex-row', floating && 'lg:gap-2 lg:[--pane-bg:var(--color-surface)]')}>
        {/* 지도: 좁으면 위(높이의 2/5), 넓은 데스크톱은 오른쪽 */}
        <div
          className={cn(
            'relative shrink-0 basis-2/5 landscape-phone:min-w-0 landscape-phone:flex-1 landscape-phone:basis-auto lg:@min-[52rem]/pane:order-last lg:@min-[52rem]/pane:min-w-0 lg:@min-[52rem]/pane:flex-1 lg:@min-[52rem]/pane:basis-auto',
            floating && 'lg:overflow-hidden lg:rounded-xl lg:border lg:border-line-subtle lg:shadow-md',
          )}
        >
          {map}
          {onClose ? (
            <Button variant="outline" size="icon" onClick={onClose} className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-20 landscape-phone:left-[max(0.75rem,env(safe-area-inset-left))] rounded-full border-line-subtle bg-surface-raised shadow-md lg:top-3 lg:right-3 lg:left-auto">
              <ArrowLeft className="lg:hidden" />
              <X className="max-lg:hidden" />
              <span className="sr-only lg:hidden">대화로 돌아가기</span>
              <span className="sr-only max-lg:hidden">일정 닫기</span>
            </Button>
          ) : null}
        </div>
        {/* 결과 목록: 모바일은 지도 위로 살짝 겹친 시트, 데스크톱은 지도 아래(좁을 때) 또는 왼쪽 칸 */}
        <div
          className={cn(
            'relative -mt-5 min-h-0 flex-1 overflow-y-auto rounded-t-xl bg-(--pane-bg) shadow-lg landscape-phone:mt-0 landscape-phone:w-[min(26rem,50%)] landscape-phone:flex-none landscape-phone:rounded-none landscape-phone:border-l landscape-phone:border-line-subtle landscape-phone:shadow-none lg:mt-0 lg:@min-[52rem]/pane:w-side-panel lg:@min-[52rem]/pane:flex-none',
            floating
              ? 'lg:rounded-xl lg:border lg:border-line-subtle lg:shadow-md'
              : 'lg:rounded-none lg:border-t lg:border-line-subtle lg:shadow-none lg:@min-[52rem]/pane:border-t-0 lg:@min-[52rem]/pane:border-r',
          )}
        >
          <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-line landscape-phone:hidden lg:hidden" aria-hidden />
          <div className={cn('mx-auto max-w-content px-5 pt-4 lg:pt-5', editBar ? 'pb-28 lg:pb-8' : 'pb-8')}>{result}</div>
        </div>
        {editBar ? (
          <>
            {/* 바 뒤 목록은 색을 더하지 않고 바탕색 그라데이션으로 자연스럽게 가림(위로 갈수록 투명).
                블러는 lg만: 폰은 스크롤마다 화면 폭 블러를 다시 칠해 버벅여서 끄고, 그라데이션을 더 진하게 */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-28 landscape-phone:left-auto landscape-phone:w-[min(26rem,50%)] bg-linear-to-t from-bg from-60% to-transparent lg:from-40% lg:backdrop-blur-md [mask-image:linear-gradient(to_top,black_70%,transparent)] lg:[mask-image:linear-gradient(to_top,black_55%,transparent)] lg:hidden"
              aria-hidden
            />
            <div className="absolute inset-x-4 bottom-4 z-10 mx-auto max-w-content landscape-phone:left-auto landscape-phone:mx-0 landscape-phone:w-[calc(min(26rem,50%)-2rem)] lg:hidden">{editBar}</div>
          </>
        ) : null}
      </div>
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
