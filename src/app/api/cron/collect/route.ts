import { after, NextResponse, type NextRequest } from 'next/server';
import { reportCollect } from '@/lib/collect/report';
import { runCollectStep, type StepResult } from '@/lib/collect/run';
import { isCronAuthorized } from '@/lib/cron/auth';
import { publicEnv, serverEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * 한 번의 예약 실행이 자기 자신을 이어 부르는 최대 단계 수.
 * Vercel은 함수가 자기 주소를 연달아 부르면 무한 반복으로 보고 508(INFINITE_LOOP_DETECTED)로 막습니다.
 * 2026-12-08 수집이 5단계 다음 호출에서 끊겼기 때문에 4단계(이어 부르기 3번)까지만 하고,
 * 나머지는 vercel.json의 다음 예약 시간(새벽 3·4시, 아침 7·8시)이 이어 갑니다.
 */
const MAX_STEPS = 4;
/** 이 시각(한국 시간) 이후에 시작한 예약 실행이 그날 마지막 기회입니다. vercel.json의 마지막 collect 시간과 맞춥니다. */
const LAST_SLOT_KST_HOUR = 8;

/**
 * 유튜브 매일 수집 (WBS 1.8). 매일 한국 시간 새벽 3·4시, 아침 7·8시쯤 Vercel이 부릅니다(vercel.json).
 * 영상 하나를 Gemini가 읽는 데 30초~2분이 걸려서, 한 번에 다 못 하면 자기 자신을 다시 불러 이어 갑니다.
 * 바로 202로 답하고 실제 일은 after()에서 합니다. 그래야 이어 부르기가 기다리지 않습니다.
 * 디스코드 요약은 하루 한 번만 가도록: 오늘 할 일을 끝냈을 때, 오류가 났을 때, 또는 마지막 예약 실행에서만 보냅니다.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const params = request.nextUrl.searchParams;
  const step = Math.max(1, Number(params.get('step') ?? '1') || 1);
  // 마지막 예약 실행인지는 첫 단계에서 정하고 이어 부를 때 넘깁니다(단계 중간에 시각이 바뀌어도 그대로).
  const last = step === 1 ? isLastSlot() || params.get('last') === '1' : params.get('last') === '1';
  // 이어 부를 주소: 공개 도메인(plavel.me)이 있으면 그쪽. *.vercel.app 주소는 배포 보호에 막힐 수 있습니다.
  const self = new URL(request.nextUrl.pathname, publicEnv.siteUrl || request.nextUrl.origin);

  after(async () => {
    try {
      const r = await runCollectStep();
      console.log('[collect]', JSON.stringify({ step, last, ...r }));
      if (!r.more) {
        if (!shouldReportStop(r, step, last)) return;
        const skipped = r.stopReason?.includes('건너뜀');
        const reason = r.retryLater && last ? `${r.stopReason} (오늘 마지막 예약 실행)` : r.stopReason;
        await reportCollect(
          skipped
            ? { kind: 'skipped', stopReason: r.stopReason!, steps: step }
            : r.retryLater
              ? { kind: 'interrupted', reason: reason!, steps: step }
              : { kind: 'finished', stopReason: reason, steps: step },
        );
        return;
      }
      if (step >= MAX_STEPS) {
        // 다음 예약 시간이 이어 갑니다. 마지막 예약 실행이면 오늘은 여기까지라 알립니다.
        if (last) await reportCollect({ kind: 'interrupted', reason: `오늘 마지막 예약 실행의 단계 수(${MAX_STEPS})를 다 씀`, steps: step });
        return;
      }
      self.searchParams.set('step', String(step + 1));
      if (last) self.searchParams.set('last', '1');
      const headers: Record<string, string> = { authorization: `Bearer ${serverEnv().cronSecret}` };
      // Vercel 배포 보호를 켠 상태에서 *.vercel.app 주소로 부를 때 필요(프로젝트 설정에서 켜면 자동으로 생김)
      if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
      const res = await fetch(self, { headers, cache: 'no-store' }).catch((e: unknown) => e);
      if (!(res instanceof Response) || !res.ok) {
        const why = res instanceof Response ? `HTTP ${res.status}` : String(res);
        console.error('[collect] 다음 단계 호출 실패', why);
        await reportCollect({ kind: 'interrupted', reason: `다음 단계(${step + 1}) 호출 실패: ${why}`, steps: step });
      }
    } catch (e) {
      console.error('[collect] 실패', step, e);
      await reportCollect({ kind: 'error', error: String(e instanceof Error ? e.message : e), steps: step });
    }
  });

  return NextResponse.json({ accepted: true, step, last }, { status: 202 });
}

function isLastSlot(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600_000).getUTCHours() >= LAST_SLOT_KST_HOUR;
}

/**
 * 멈췄을 때 디스코드로 알릴지. 같은 날 여러 예약 실행이 돌아서, 할 일 없이 끝난 실행까지 알리면 하루에 여러 번 옵니다.
 * - 서버 혼잡으로 접었으면: 마지막 예약 실행일 때만(앞 실행은 다음 실행이 이어 감)
 * - 첫 단계에서 아무것도 안 하고 끝났으면(이미 목표 도달 등): 이미 앞 실행이 알렸으므로 보내지 않음. 단 마지막 실행에서 처리할 영상이 없는 건 알림
 * - 그 밖(이번 실행에서 일을 하고 끝남, 키 없음 등): 알림. 키 없음은 마지막 실행에서만
 */
function shouldReportStop(r: StepResult, step: number, last: boolean) {
  if (r.retryLater) return last;
  if (r.stopReason?.includes('건너뜀')) return last;
  const didNothing = step === 1 && r.processed === 0 && r.failed === 0;
  if (didNothing) return last && !/도달/.test(r.stopReason ?? '');
  return true;
}
