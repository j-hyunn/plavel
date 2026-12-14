/** ExchangeRate-API 공개 주소(open.er-api.com) 응답 → 환율 목록 (네트워크 없이 테스트하려고 따로 둠) */
export type Rate = { currency: string; rateKrw: number; name: string };

export class ExchangeResponseError extends Error {}

type OpenErResponse = {
  result?: string;
  'error-type'?: string;
  base_code?: string;
  time_last_update_unix?: number;
  rates?: Record<string, number>;
};

/** 한국 시간 날짜(YYYY-MM-DD) */
export const kstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/**
 * 원화 기준 응답(`/v6/latest/KRW`, 1원 = ?외화) → 1외화 = ?원. 원화 줄은 뺌.
 * date는 그 값이 갱신된 날(한국 시간).
 */
export function parseOpenErRates(json: unknown): { date: string; rates: Rate[] } {
  const r = (json ?? {}) as OpenErResponse;
  if (r.result !== 'success') throw new ExchangeResponseError(`환율 API 오류: ${r['error-type'] ?? '응답 형식이 아님'}`);
  if (r.base_code !== 'KRW') throw new ExchangeResponseError(`환율 API 기준 통화가 KRW가 아님: ${r.base_code}`);
  const date = kstDate(r.time_last_update_unix ? new Date(r.time_last_update_unix * 1000) : new Date());
  const rates: Rate[] = [];
  for (const [currency, v] of Object.entries(r.rates ?? {})) {
    if (currency === 'KRW' || !/^[A-Z]{3}$/.test(currency) || !Number.isFinite(v) || v <= 0) continue;
    const rateKrw = Math.round((1 / v) * 1e6) / 1e6; // 표가 소수 6자리라 0이 되는 통화는 뺌
    if (rateKrw > 0) rates.push({ currency, rateKrw, name: currency });
  }
  return { date, rates };
}

/** 공개 주소 약관상 환율을 쓰는 화면에 다는 출처 링크 */
export const EXCHANGE_ATTRIBUTION = { label: 'Rates By Exchange Rate API', url: 'https://www.exchangerate-api.com' } as const;
