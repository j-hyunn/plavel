import 'server-only';
import { headers } from 'next/headers';
import { publicEnv } from '@/lib/env';

/** 요청이 들어온 주소(미리보기 주소·plavel.me·localhost)를 그대로 씁니다. */
export async function requestOrigin() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
  return host ? `${proto}://${host}` : publicEnv.siteUrl || 'http://localhost:3000';
}
