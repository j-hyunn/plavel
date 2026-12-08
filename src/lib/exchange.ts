import 'server-only';
import { serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { parseEximRates, type Rate } from './exchange-parse';

/**
 * 환율 (WBS 2.9) — 한국수출입은행 현재환율 API(매매기준율), 하루 1회(한국 시간 12시쯤) 갱신해 exchange_rates 표에 저장.
 * 은행 영업일 11시쯤 그날 값이 나오고, 주말·공휴일·11시 전엔 빈 목록 → 표의 가장 최근 값을 씁니다.
 * 키: KOREAEXIM_API_KEY (koreaexim.go.kr > 오픈API > 인증키 발급). 주소는 2026-05부터 oapi.koreaexim.go.kr.
 */
const API = 'https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON';

export class ExchangeError extends Error {}

const kstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

export async function fetchEximRates(date = kstDate()): Promise<Rate[]> {
  const key = serverEnv().koreaeximApiKey;
  if (!key) throw new ExchangeError('KOREAEXIM_API_KEY가 없습니다');
  const u = new URL(API);
  u.searchParams.set('authkey', key);
  u.searchParams.set('searchdate', date.replaceAll('-', ''));
  u.searchParams.set('data', 'AP01');
  const res = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new ExchangeError(`수출입은행 ${res.status}`);
  return parseEximRates(await res.json());
}

/** 오늘 환율을 받아 표에 저장. 아직 안 나온 날(주말 등)이면 saved 0 */
export async function refreshExchangeRates() {
  const date = kstDate();
  const rates = await fetchEximRates(date);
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
