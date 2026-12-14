import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { kstDate, parseOpenErRates, type Rate } from './exchange-parse';

/**
 * 환율 (WBS 2.9) — ExchangeRate-API 공개 주소(키 없음, 원화 기준 166개 통화), 하루 1회 갱신해 exchange_rates 표에 저장.
 * 값은 매일 한국 시간 9시쯤 바뀌고, 응답에 다음 갱신 시각이 옴. 하루 1번만 부르면 호출 제한에 안 걸림.
 * 약관: 저장·상업용 환산 허용, 다시 배포 금지, 환율을 쓰는 화면에 "Rates By Exchange Rate API" 링크(EXCHANGE_ATTRIBUTION).
 */
const API = 'https://open.er-api.com/v6/latest/KRW';

export class ExchangeError extends Error {}

export async function fetchRates(): Promise<{ date: string; rates: Rate[] }> {
  const res = await fetch(API, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new ExchangeError(`환율 API ${res.status}`);
  return parseOpenErRates(await res.json());
}

/** 오늘 환율을 받아 표에 저장(같은 날이면 덮어씀) */
export async function refreshExchangeRates() {
  const { date, rates } = await fetchRates();
  if (!rates.length) return { date, saved: 0 };
  const db = createAdminClient();
  const { error } = await db.from('exchange_rates').upsert(
    rates.map((r) => ({ date, currency: r.currency, rate_krw: r.rateKrw, name: r.name, fetched_at: new Date().toISOString() })),
    { onConflict: 'date,currency' },
  );
  if (error) throw error;
  return { date, saved: rates.length };
}

/** 가장 최근 환율(1외화 = ?원). 없으면 null */
export async function latestRate(currency: string): Promise<{ date: string; rateKrw: number } | null> {
  if (currency === 'KRW') return { date: kstDate(), rateKrw: 1 };
  const db = createAdminClient();
  const { data, error } = await db
    .from('exchange_rates')
    .select('date, rate_krw')
    .eq('currency', currency)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? { date: data.date as string, rateKrw: Number(data.rate_krw) } : null;
}

/** 현지 통화 금액 → 원화(10원 단위 반올림). 환율이 없으면 null */
export async function toKrw(amount: number, currency: string) {
  const r = await latestRate(currency);
  return r ? { krw: Math.round((amount * r.rateKrw) / 10) * 10, rateDate: r.date } : null;
}
