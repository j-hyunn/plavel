import 'server-only';
import { serverEnv } from '@/lib/env';

/** Vercel 예약 작업은 Authorization: Bearer <CRON_SECRET> 를 붙여 부릅니다. 다른 사람이 부르면 거절. */
export function isCronAuthorized(request: Request) {
  const { cronSecret } = serverEnv();
  if (!cronSecret) return false;
  return request.headers.get('authorization') === `Bearer ${cronSecret}`;
}
