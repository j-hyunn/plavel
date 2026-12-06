import { after, NextResponse, type NextRequest } from 'next/server';
import { reportCollect } from '@/lib/collect/report';
import { runCollectStep } from '@/lib/collect/run';
import { isCronAuthorized } from '@/lib/cron/auth';
import { publicEnv, serverEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** 한 번의 실행이 여러 단계로 이어질 때 최대 단계 수(무한 반복 방지) */
const MAX_STEPS = 40;

/**
 * 유튜브 매일 수집 (WBS 1.8). 매일 한국 시간 새벽 3시쯤 Vercel이 부릅니다(vercel.json).
 * 영상 하나를 Gemini가 읽는 데 30초~2분이 걸려서, 한 번에 다 못 하면 자기 자신을 다시 불러 이어 갑니다.
 * 바로 202로 답하고 실제 일은 after()에서 합니다. 그래야 이어 부르기가 기다리지 않습니다.
 * 마지막 단계(또는 중단·오류)에서만 디스코드로 요약을 보냅니다. 중간 단계마다 보내면 알림이 여러 번 옵니다.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const step = Math.max(1, Number(request.nextUrl.searchParams.get('step') ?? '1') || 1);
  // 이어 부를 주소: 공개 도메인(plavel.me)이 있으면 그쪽. *.vercel.app 주소는 배포 보호에 막힐 수 있습니다.
  const self = new URL(request.nextUrl.pathname, publicEnv.siteUrl || request.nextUrl.origin);

  after(async () => {
    try {
      const r = await runCollectStep();
      console.log('[collect]', JSON.stringify({ step, ...r }));
      if (!r.more) {
        const skipped = r.stopReason?.includes('건너뜀');
        await reportCollect(
          skipped ? { kind: 'skipped', stopReason: r.stopReason!, steps: step } : { kind: 'finished', stopReason: r.stopReason, steps: step },
        );
        return;
      }
      if (step >= MAX_STEPS) {
        await reportCollect({ kind: 'interrupted', reason: `최대 단계 수(${MAX_STEPS})에 걸려 멈춤`, steps: step });
        return;
      }
      self.searchParams.set('step', String(step + 1));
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

  return NextResponse.json({ accepted: true, step }, { status: 202 });
}
