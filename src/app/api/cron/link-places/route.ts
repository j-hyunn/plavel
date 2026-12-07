import { after, NextResponse, type NextRequest } from 'next/server';
import { isCronAuthorized } from '@/lib/cron/auth';
import { publicEnv, serverEnv } from '@/lib/env';
import { reportLink } from '@/lib/places/link-report';
import { runLinkStep, type LinkStepResult } from '@/lib/places/link';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_STEPS = 20;

/**
 * 영상 속 장소 연결 (WBS 2.6). 매일 한국 시간 05시쯤(수집 03시 뒤, 백업 06시 전) Vercel이 부릅니다.
 * 수집 작업처럼 바로 202로 답하고, 시간이 모자라면 자기 자신을 다시 불러 이어 갑니다.
 * 단계별 숫자는 쿼리(acc)로 넘겨 마지막에 한 번만 디스코드로 요약합니다.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const step = Math.max(1, Number(request.nextUrl.searchParams.get('step') ?? '1') || 1);
  const acc = parseAcc(request.nextUrl.searchParams.get('acc'));
  const self = new URL(request.nextUrl.pathname, publicEnv.siteUrl || request.nextUrl.origin);

  after(async () => {
    try {
      const r = await runLinkStep({ first: step === 1 });
      const total = add(acc, r);
      console.log('[link-places]', JSON.stringify({ step, ...r }));
      if (!r.more || step >= MAX_STEPS) {
        await reportLink({ ...total, stopReason: r.more ? `최대 단계 수(${MAX_STEPS})에 걸려 멈춤` : r.stopReason, steps: step });
        return;
      }
      self.searchParams.set('step', String(step + 1));
      self.searchParams.set('acc', JSON.stringify(total));
      const headers: Record<string, string> = { authorization: `Bearer ${serverEnv().cronSecret}` };
      if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
      const res = await fetch(self, { headers, cache: 'no-store' }).catch((e: unknown) => e);
      if (!(res instanceof Response) || !res.ok) {
        const why = res instanceof Response ? `HTTP ${res.status}` : String(res);
        await reportLink({ ...total, stopReason: `다음 단계(${step + 1}) 호출 실패: ${why}`, steps: step, failed: true });
      }
    } catch (e) {
      console.error('[link-places] 실패', step, e);
      await reportLink({ ...acc, stopReason: String(e instanceof Error ? e.message : e), steps: step, failed: true });
    }
  });

  return NextResponse.json({ accepted: true, step }, { status: 202 });
}

type Counts = Omit<LinkStepResult, 'more' | 'stopReason'>;
const ZERO: Counts = { matched: 0, reused: 0, unmatched: 0, errors: 0, hoursChecked: 0, hoursFound: 0, googleCalls: 0, kakaoCalls: 0 };

function parseAcc(s: string | null): Counts {
  try {
    const o = JSON.parse(s ?? '{}');
    return Object.fromEntries(Object.keys(ZERO).map((k) => [k, Number(o[k]) || 0])) as Counts;
  } catch {
    return { ...ZERO };
  }
}

function add(a: Counts, b: LinkStepResult): Counts {
  return Object.fromEntries(Object.keys(ZERO).map((k) => [k, a[k as keyof Counts] + b[k as keyof Counts]])) as Counts;
}
