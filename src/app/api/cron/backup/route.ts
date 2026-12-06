import { NextResponse, type NextRequest } from 'next/server';
import { runBackup } from '@/lib/backup';
import { isCronAuthorized } from '@/lib/cron/auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** 매일 백업 (WBS 1.9). 수집이 끝난 뒤 한국 시간 아침 6시쯤 Vercel이 부릅니다(vercel.json). */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const r = await runBackup();
    console.log('[backup]', JSON.stringify(r));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error('[backup] 실패', e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
