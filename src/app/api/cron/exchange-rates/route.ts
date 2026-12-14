import { NextResponse, type NextRequest } from 'next/server';
import { isCronAuthorized } from '@/lib/cron/auth';
import { refreshExchangeRates } from '@/lib/exchange';
import { sendDiscord } from '@/lib/notify/discord';

export const dynamic = 'force-dynamic';

/** 매일 환율 갱신 (WBS 2.9). 환율 API(open.er-api.com)가 한국 시간 9시쯤 값을 바꿔서 12시 반에 부릅니다(vercel.json). 키 없음. */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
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
