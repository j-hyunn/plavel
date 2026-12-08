import { after, NextResponse, type NextRequest } from 'next/server';
import { reportCollect } from '@/lib/collect/report';
import { runCollectStep, type StepResult } from '@/lib/collect/run';
import { isCronAuthorized } from '@/lib/cron/auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * 이 시각(한국 시간) 이후의 예약 실행이 그날 마지막 기회입니다. vercel.json의 마지막 collect 시간(12시)과 맞춥니다.
 * 마지막 실행에서는 목표를 못 채웠어도 그날 결과를 디스코드로 알립니다.
 */
const LAST_SLOT_KST_HOUR = 12;

/**
 * 유튜브 매일 수집 (WBS 1.8). 한국 시간 새벽 1시부터 낮 12시까지 매시 한 번 Vercel이 부릅니다(vercel.json).
 * 한 번 부를 때 약 2~4분 동안 영상을 읽고 끝냅니다. 남은 영상은 다음 시간 예약 실행이 이어 갑니다.
 *
 * 예전에는 자기 자신을 다시 불러 이어 갔지만, Vercel이 이를 무한 반복으로 보고 막거나(508, 2026-12-08 03시)
 * 아무 기록 없이 끊겨(2026-12-08 10시) 알림까지 사라졌습니다. 그래서 이어 부르기를 없앴습니다.
 *
 * 디스코드 요약은 하루 한 번만 가도록: 이번 실행에서 오늘 목표를 채웠을 때, 오류가 났을 때, 또는 마지막 예약 실행에서만 보냅니다.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const last = isLastSlot() || request.nextUrl.searchParams.get('last') === '1';

  after(async () => {
    try {
      const r = await runCollectStep();
      console.log('[collect]', JSON.stringify({ last, ...r }));
      if (!shouldReport(r, last)) return;
      if (r.stopReason?.includes('건너뜀')) {
        await reportCollect({ kind: 'skipped', stopReason: r.stopReason, steps: 1 });
      } else if (r.more || r.retryLater) {
        // 마지막 실행인데 목표를 못 채움
        const why = r.retryLater ? r.stopReason : '오늘 예약 실행 시간을 다 씀';
        await reportCollect({ kind: 'interrupted', reason: `${why} (오늘 마지막 예약 실행)`, steps: 1 });
      } else {
        await reportCollect({ kind: 'finished', stopReason: r.stopReason, steps: 1 });
      }
    } catch (e) {
      console.error('[collect] 실패', e);
      await reportCollect({ kind: 'error', error: String(e instanceof Error ? e.message : e), steps: 1 });
    }
  });

  return NextResponse.json({ accepted: true, last }, { status: 202 });
}

function isLastSlot(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600_000).getUTCHours() >= LAST_SLOT_KST_HOUR;
}

/**
 * 디스코드로 알릴지. 하루에 여러 번 실행되므로 할 일 없이 끝난 실행까지 알리면 알림이 여러 번 옵니다.
 * - 마지막 예약 실행: 이번에 영상을 시도했거나(앞 실행들이 목표를 못 채움) 키가 없어 건너뛰었으면 알림
 * - 그 밖: 이번 실행에서 영상을 시도하고 오늘 할 일을 끝냈을 때만(목표 도달·처리할 영상 없음 등)
 * 할 일이 없어 바로 끝난 실행은 앞 실행이 이미 알렸으므로 보내지 않습니다.
 */
function shouldReport(r: StepResult, last: boolean) {
  const didWork = r.processed > 0 || r.failed > 0;
  if (r.stopReason?.includes('건너뜀')) return last;
  if (last) return didWork;
  return didWork && !r.more && !r.retryLater;
}
