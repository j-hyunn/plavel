import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 개발 화면 왼쪽 아래 Next 표시를 끕니다.
  devIndicators: false,
  // 카카오 지도가 localhost를 받지 않아 로컬은 http://dev.plavel.me:3000(DNS → 127.0.0.1)으로 엽니다.
  allowedDevOrigins: ['dev.plavel.me'],
};

export default nextConfig;
