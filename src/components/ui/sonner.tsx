'use client';

import type { CSSProperties } from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { CircleCheck, CircleAlert, Info, TriangleAlert, LoaderCircle } from 'lucide-react';

/**
 * 화면 아래 잠깐 뜨는 알림 (sonner). 앱 맨 바깥에 <Toaster /> 하나를 두고,
 * 어디서든 toast('링크를 복사했어요') 로 띄웁니다. 색은 글자색 바탕의 반전 알약.
 */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-center"
      offset={96}
      mobileOffset={96}
      icons={{
        success: <CircleCheck className="size-5 text-success" />,
        info: <Info className="size-5" />,
        warning: <TriangleAlert className="size-5 text-warning" />,
        error: <CircleAlert className="size-5 text-danger" />,
        loading: <LoaderCircle className="size-5 animate-spin" />,
      }}
      toastOptions={{
        classNames: {
          toast: '!w-auto !mx-auto !rounded-full !px-5 !py-3 !shadow-lg !gap-2 !text-label !font-semibold !font-sans',
        },
      }}
      style={
        {
          '--normal-bg': 'var(--text-primary)',
          '--normal-text': 'var(--bg)',
          '--normal-border': 'transparent',
          '--width': 'fit-content',
        } as CSSProperties
      }
      {...props}
    />
  );
}

export { toast } from 'sonner';
