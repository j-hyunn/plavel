import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import { Toaster } from '@/components/ui/sonner';
import { palette } from '@/theme/palette';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://plavel.me'),
  title: { default: 'Plavel · 대화로 짜는 여행', template: '%s · Plavel' },
  description: '말로 원하는 걸 이야기하면 지도 동선, 날짜별 일정, 예산표, 예약 링크를 한 번에 만들어 드려요.',
  openGraph: { siteName: 'Plavel', locale: 'ko_KR', type: 'website' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: palette.gray[50] },
    { media: '(prefers-color-scheme: dark)', color: palette.gray[950] },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  // 다크 모드는 기기 설정을 따릅니다. 강제로 바꾸려면 <html data-theme="dark">.
  return (
    <html lang="ko">
      <body className="min-h-dvh bg-bg text-body text-fg antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
