import { after, NextResponse, type NextRequest } from 'next/server';
import { isCronAuthorized } from '@/lib/cron/auth';
import { reportLink } from '@/lib/places/link-report';
import { runLinkStep, type LinkStepResult } from '@/lib/places/link';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** vercel.json의 link-places 예약 시간(한국 시간)과 맞춥니다. 첫 실행에서만 30일 지난 구글 좌표를 지웁니다. */
const FIRST_SLOT_KST_HOUR = 13;
const LAST_SLOT_KST_HOUR = 16;

/**
 * 영상 속 장소 연결 (WBS 2.6). 수집(01~12시)이 끝난 뒤 한국 시간 13~16시 매시 한 번 Vercel이 부릅니다(vercel.json).
 * 한 번에 한 묶음(최대 40곳, 약 200초)만 처리하고 끝냅니다. 남은 장소는 다음 시간 예약 실행이 이어 갑니다.
 * 수집 작업과 같은 이유로 자기 자신을 다시 부르지 않습니다(Vercel이 무한 반복으로 보고 508로 막음, 2026-12-08).
 *
 * 디스코드 요약은 하루 한 번만: 이번 실행에서 대기 장소를 다 처리했을 때, 오류가 났을 때, 또는 마지막 예약 실행에서 일을 했을 때.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const hour = kstHour();
  const first = hour === FIRST_SLOT_KST_HOUR || request.nextUrl.searchParams.get('first') === '1';
  const last = hour >= LAST_SLOT_KST_HOUR || request.nextUrl.searchParams.get('last') === '1';

  after(async () => {
    try {
      const r = await runLinkStep({ first });
      console.log('[link-places]', JSON.stringify({ first, last, ...r }));
      if (!shouldReport(r, last)) return;
      const stopReason = r.more ? `오늘 예약 실행 시간을 다 씀, 남은 장소는 내일 이어 감${r.stopReason ? ` (${r.stopReason})` : ''}` : r.stopReason;
      await reportLink({ ...r, stopReason, steps: 1 });
    } catch (e) {
      console.error('[link-places] 실패', e);
      await reportLink({ ...ZERO, stopReason: String(e instanceof Error ? e.message : e), steps: 1, failed: true });
    }
  });

  return NextResponse.json({ accepted: true, first, last }, { status: 202 });
}

function kstHour(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600_000).getUTCHours();
}

function shouldReport(r: LinkStepResult, last: boolean) {
  const didWork = r.matched + r.reused + r.unmatched + r.skipped + r.errors + r.hoursChecked > 0;
  if (last) return didWork;
  return didWork && !r.more;
}

const ZERO: Omit<LinkStepResult, 'more' | 'stopReason'> = { matched: 0, reused: 0, unmatched: 0, skipped: 0, errors: 0, hoursChecked: 0, hoursFound: 0, googleCalls: 0, kakaoCalls: 0 };
