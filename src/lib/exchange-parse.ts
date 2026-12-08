/** 수출입은행 응답 → 환율 목록 (네트워크 없이 테스트하려고 따로 둠) */
export type Rate = { currency: string; rateKrw: number; name: string };

export class EximResponseError extends Error {}

type EximRow = { result?: number; cur_unit?: string; cur_nm?: string; deal_bas_r?: string };

const RESULT: Record<number, string> = { 2: 'DATA 코드 오류', 3: '인증키 오류', 4: '하루 호출 한도 초과' };

/** "JPY(100)" → JPY, 100으로 나눔. "1,370.5" 같은 쉼표 숫자 처리. 원화(KRW) 줄은 뺌 */
export function parseEximRates(json: unknown): Rate[] {
  if (!Array.isArray(json)) throw new EximResponseError('수출입은행 응답 형식이 아님');
  const rows = json as EximRow[];
  const bad = rows.find((r) => r.result && r.result !== 1);
  if (bad) throw new EximResponseError(`수출입은행 오류: ${RESULT[bad.result!] ?? bad.result}`);
  const out: Rate[] = [];
  for (const r of rows) {
    const m = /^([A-Z]{3})(?:\((\d+)\))?$/.exec((r.cur_unit ?? '').trim());
    const v = Number((r.deal_bas_r ?? '').replace(/,/g, ''));
    if (!m || !Number.isFinite(v) || v <= 0 || m[1] === 'KRW') continue;
    const unit = Number(m[2] ?? 1);
    out.push({ currency: m[1], rateKrw: Math.round((v / unit) * 1e6) / 1e6, name: r.cur_nm ?? m[1] });
  }
  return out;
}
