import type { MetadataRoute } from 'next';

// 홈 화면에 추가했을 때 쓰는 앱 정보와 아이콘. 파비콘은 같은 폴더의 favicon.ico · icon.png · apple-icon.png.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Plavel · 대화로 짜는 여행',
    short_name: 'Plavel',
    lang: 'ko',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
