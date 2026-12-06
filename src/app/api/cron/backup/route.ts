import { NextResponse, type NextRequest } from 'next/server';
import { runBackup } from '@/lib/backup';
import { isCronAuthorized } from '@/lib/cron/auth';
import { sendDiscord } from '@/lib/notify/discord';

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
    // 백업은 실패할 때만 알립니다(성공은 매일 조용히).
    await sendDiscord({ title: '❌ 백업 실패', description: String(e instanceof Error ? e.message : e).slice(0, 1000), color: 0xe74c3c });
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
