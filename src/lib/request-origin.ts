import 'server-only';
import { headers } from 'next/headers';
import { publicEnv } from '@/lib/env';

/** 요청이 들어온 주소(미리보기 주소·plavel.me·localhost·dev.plavel.me)를 그대로 씁니다. */
export async function requestOrigin() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  // 로컬 개발 서버(localhost, dev.plavel.me:3000)는 https가 없어 http로 둡니다.
  const proto =
    h.get('x-forwarded-proto') ??
    (process.env.NODE_ENV === 'development' || host?.startsWith('localhost') ? 'http' : 'https');
  return host ? `${proto}://${host}` : publicEnv.siteUrl || 'http://localhost:3000';
}
