import { NextResponse, type NextRequest } from 'next/server';
import { isCronAuthorized } from '@/lib/cron/auth';
import { serverEnv } from '@/lib/env';
import { refreshExchangeRates } from '@/lib/exchange';
import { sendDiscord } from '@/lib/notify/discord';

export const dynamic = 'force-dynamic';

/** 매일 환율 갱신 (WBS 2.9). 수출입은행이 11시쯤 값을 내서 한국 시간 12시 반에 부릅니다(vercel.json). */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!serverEnv().koreaeximApiKey) return NextResponse.json({ ok: true, skipped: 'KOREAEXIM_API_KEY 없음' });
  try {
    const r = await refreshExchangeRates();
    console.log('[exchange-rates]', JSON.stringify(r));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error('[exchange-rates] 실패', e);
    await sendDiscord({ title: '❌ 환율 갱신 실패', description: String(e instanceof Error ? e.message : e).slice(0, 1000), color: 0xe74c3c });
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
