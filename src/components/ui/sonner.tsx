'use client';

import type { CSSProperties, ReactNode } from 'react';
import { Toaster as Sonner, toast as sonnerToast, type ToasterProps } from 'sonner';
import { Bell, CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

/** 토스트 앞 아이콘: 상태 색의 옅은 원 안에 20px 아이콘. */
function ToastIcon({ tone, children }: { tone: 'primary' | 'success' | 'warning' | 'danger'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-5',
        tone === 'primary' && 'bg-primary-soft text-primary-soft-fg',
        tone === 'success' && 'bg-success-soft text-success-fg',
        tone === 'warning' && 'bg-warning-soft text-warning-fg',
        tone === 'danger' && 'bg-danger-soft text-danger-fg',
      )}
    >
      {children}
    </span>
  );
}

/**
 * 화면 아래 잠깐 뜨는 알림 (sonner). 앱 맨 바깥에 <Toaster /> 하나를 두고, 어디서든 toast()로 띄웁니다.
 *
 * 모양: 떠 있는 카드(surface-raised, radius-xl, shadow-lg, 다크는 테두리로 층 구분)
 * + 상태 색 원형 아이콘 + 제목·설명 두 줄 + 오른쪽 글자 버튼(action).
 *   toast('일정을 저장했어요')
 *   toast.success('링크를 복사했어요', { description: '카톡에 붙여 넣어 보세요' })
 *   toast.error('연결이 끊겼어요', { action: { label: '다시 시도', onClick: retry } })
 *
 * 배치: sonner 토스트는 position:absolute 라 목록(ol)을 넉넉한 폭으로 두고(데스크톱 --width, 모바일 화면 전체)
 * 토스트를 그 안에서 left·right 0 + mx-auto 로 가운데에 놓습니다. 모바일은 좌우 16px 여백.
 */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-center"
      offset={{ bottom: 96 }}
      mobileOffset={{ bottom: 96, left: 0, right: 0 }}
      gap={8}
      icons={{
        success: <ToastIcon tone="success"><CircleCheck /></ToastIcon>,
        info: <ToastIcon tone="primary"><Info /></ToastIcon>,
        warning: <ToastIcon tone="warning"><TriangleAlert /></ToastIcon>,
        error: <ToastIcon tone="danger"><CircleAlert /></ToastIcon>,
        loading: <ToastIcon tone="primary"><LoaderCircle className="animate-spin" /></ToastIcon>,
      }}
      toastOptions={{
        // sonner 기본 모양을 끄고 아래 클래스로만 그림 (배치·쌓임 움직임은 sonner 그대로)
        unstyled: true,
        classNames: {
          toast: cn(
            '!left-0 !right-0 !mx-auto w-full max-w-[calc(100%-32px)]',
            'flex items-center gap-3 rounded-xl border border-line-subtle bg-surface-raised py-3 pr-3 pl-3 shadow-lg',
            'font-sans text-fg',
          ),
          icon: 'flex shrink-0',
          content: 'flex min-w-0 flex-1 flex-col gap-0.5 py-0.5',
          title: 'text-label font-semibold text-fg',
          description: 'text-secondary text-fg-secondary',
          actionButton:
            'ml-1 h-9 shrink-0 cursor-pointer rounded-full px-3 text-label font-semibold text-primary transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          cancelButton:
            'h-9 shrink-0 cursor-pointer rounded-full px-3 text-label text-fg-secondary transition-colors hover:bg-surface-hover',
          closeButton:
            '!left-auto !right-0 top-0 flex size-6 -translate-y-1/3 translate-x-1/3 items-center justify-center rounded-full border border-line-subtle bg-surface-raised text-fg-secondary shadow-sm hover:bg-surface-hover [&_svg]:size-3',
        },
      }}
      style={{ '--width': '400px' } as CSSProperties}
      {...props}
    />
  );
}

/**
 * sonner toast 그대로 + 기본(종류 없는) 토스트에도 블루 종 아이콘을 붙입니다.
 * toast.success / error / warning / info / loading / promise / dismiss 등은 sonner 것과 같습니다.
 */
export const toast = Object.assign(
  (message: Parameters<typeof sonnerToast>[0], data?: Parameters<typeof sonnerToast>[1]) =>
    sonnerToast(message, {
      icon: (
        <ToastIcon tone="primary">
          <Bell />
        </ToastIcon>
      ),
      ...data,
    }),
  sonnerToast,
) as typeof sonnerToast;
