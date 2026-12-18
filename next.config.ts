import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 개발 화면 왼쪽 아래 Next 표시를 끕니다.
  devIndicators: false,
  // 카카오 지도가 localhost를 받지 않아 로컬은 http://dev.plavel.me:3000(DNS → 127.0.0.1)으로 엽니다.
  allowedDevOrigins: ['dev.plavel.me'],
  // 공유 미리보기 그림(5.2, src/app/t/[slug]/opengraph-image.tsx)이 읽는 글꼴·로고를 배포 묶음에 넣습니다.
  outputFileTracingIncludes: {
    '/t/[slug]/opengraph-image': [
      './node_modules/pretendard/dist/public/static/Pretendard-Bold.otf',
      './node_modules/pretendard/dist/public/static/Pretendard-Medium.otf',
      './public/plavel-logo.png',
    ],
  },
};

export default nextConfig;
