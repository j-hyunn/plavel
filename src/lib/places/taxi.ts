import type { RouteLeg } from './types';

/**
 * 해외 택시·그랩 요금 추정 (WBS 3.5, docs/test-scenarios.md "해외 택시·그랩 요금은 추정").
 * 구글 Routes API는 택시 요금을 주지 않아서, 나라별 기본요금 + km당 요금 표로 차량 경로 거리에서 계산합니다.
 * 국내는 카카오모빌리티가 택시 요금을 직접 줘서 이 표를 쓰지 않습니다(경로를 못 받았을 때만 KR 줄).
 * 화면엔 반드시 "추정". 값·출처는 docs/budget.md, 고칠 땐 둘 다 고칩니다.
 * 브라우저에서도 씁니다(예산 다시 계산). 서버 전용 코드를 넣지 마세요.
 */

export type TaxiFare = {
  currency: string;
  /** 기본요금(기본 거리 포함) */
  base: number;
  /** 기본요금에 들어 있는 거리(km) */
  baseKm: number;
  /** 그 뒤 km당 */
  perKm: number;
  /** 최저 요금(파리처럼 따로 있을 때) */
  min?: number;
  /** 무엇 기준인지 */
  basis: string;
};

/** 2026-12-14 Claude 초안(공개 요금표·그랩 앱 대략값). 제현 확인 전 */
export const TAXI_FARES: Record<string, TaxiFare> = {
  KR: { currency: 'KRW', base: 4800, baseKm: 1.6, perKm: 1000, basis: '서울 중형 택시(카카오모빌리티 경로가 없을 때만)' },
  JP: { currency: 'JPY', base: 500, baseKm: 1.1, perKm: 400, basis: '도쿄 택시(오사카·오키나와도 비슷하게 봄)' },
  TW: { currency: 'TWD', base: 85, baseKm: 1.25, perKm: 25, basis: '타이베이 택시' },
  TH: { currency: 'THB', base: 50, baseKm: 1, perKm: 12, basis: '방콕 그랩 일반' },
  VN: { currency: 'VND', base: 29000, baseKm: 2, perKm: 13000, basis: '다낭·나트랑 그랩 4인승' },
  PH: { currency: 'PHP', base: 60, baseKm: 1, perKm: 18, basis: '세부 그랩' },
  HK: { currency: 'HKD', base: 29, baseKm: 2, perKm: 11, basis: '홍콩 빨간 택시(시내)' },
  SG: { currency: 'SGD', base: 4.5, baseKm: 1, perKm: 0.9, basis: '싱가포르 택시·그랩' },
  FR: { currency: 'EUR', base: 4.5, baseKm: 0, perKm: 1.5, min: 8, basis: '파리 택시(낮 요금)' },
  GU: { currency: 'USD', base: 4, baseKm: 0, perKm: 1.5, basis: '괌 택시' },
};

/** 차 한 대에 타는 사람 수(택시 요금은 차 한 대 기준이라 1인 예산은 나눔) */
export const TAXI_SEATS = 4;

/** 차량 거리(m)로 택시 요금 추정(현지 통화, 차 한 대). 표에 없는 나라면 null */
export function taxiFare(country: string | undefined, distanceM: number): { amount: number; currency: string } | null {
  const t = country ? TAXI_FARES[country] : undefined;
  if (!t) return null;
  const km = Math.max(0, distanceM / 1000);
  const raw = t.base + Math.max(0, km - t.baseKm) * t.perKm;
  const amount = Math.max(raw, t.min ?? 0);
  // 통화마다 알맞게 반올림(동은 1,000동, 엔·원은 10, 나머지는 0.5 단위)
  const step = t.currency === 'VND' ? 1000 : t.currency === 'KRW' || t.currency === 'JPY' ? 10 : t.perKm < 2 ? 0.5 : 1;
  return { amount: Math.round(amount / step) * step, currency: t.currency };
}

/** 택시 구간이면 추정 요금을 붙입니다(이미 요금이 있으면 그대로) */
export function withTaxiFare(leg: RouteLeg, country: string | undefined): RouteLeg {
  if (leg.mode !== 'drive' || leg.fare) return leg;
  const fare = taxiFare(country, leg.distanceM);
  return fare ? { ...leg, fare: { ...fare, estimated: true } } : leg;
}
