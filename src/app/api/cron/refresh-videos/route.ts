import { NextResponse, type NextRequest } from 'next/server';
import { isCronAuthorized } from '@/lib/cron/auth';
import { refreshVideoApiData } from '@/lib/collect/refresh';
import { sendDiscord } from '@/lib/notify/discord';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * 유튜브 API 값 30일 규칙(WBS 4.6b, 정책 III.E.4). 한국 시간 17시 하루 한 번(vercel.json, 수집·장소 연결이 끝난 뒤).
 * 받은 지 25일 넘은 영상만 videos.list로 다시 받고 사라진 영상은 지웁니다. 하루 몇 단위라 기본 한도 안.
 * 디스코드는 지운 영상이 있거나, 지우기를 멈췄거나, 실패했을 때만 알립니다.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const r = await refreshVideoApiData();
    console.log('[refresh-videos]', JSON.stringify(r));
    if (r.removed || r.heldBack) {
      await sendDiscord({
        title: r.heldBack ? '⚠️ 유튜브 영상 다시 받기: 지우기 멈춤' : '🧹 유튜브 영상 다시 받기',
        description: [`확인 ${r.checked}개 · 고침 ${r.updated}개 · 지움 ${r.removed}개(비공개·삭제)`, r.stopReason].filter(Boolean).join('\n'),
        color: r.heldBack ? 0xf1c40f : 0x2ecc71,
      });
    }
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error('[refresh-videos] 실패', e);
    await sendDiscord({ title: '❌ 유튜브 영상 다시 받기 실패', description: String(e instanceof Error ? e.message : e).slice(0, 1000), color: 0xe74c3c });
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
