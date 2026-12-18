import type { TripPlan } from '@/lib/agent/plan';
import { tripDates, tripMeta } from './format';
import { placeCount } from './saved';

/**
 * 공유 링크(WBS 5.2)의 순수 함수. 규칙은 docs/plan.md "공유 링크".
 * 주소는 /t/<slug>. slug는 여행 ID와 상관없는 무작위 글자라 주소로 다른 여행을 짐작할 수 없습니다.
 */

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** 12글자(헷갈리는 0·O·1·l·I 뺀 56자) ≈ 70비트 */
export const SHARE_SLUG_LENGTH = 12;
const SLUG = new RegExp(`^[${ALPHABET}]{${SHARE_SLUG_LENGTH}}$`);

/** 새 공유 주소 글자. 거절 샘플링으로 글자마다 같은 확률 */
export function newShareSlug(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const limit = 256 - (256 % ALPHABET.length);
  let out = '';
  while (out.length < SHARE_SLUG_LENGTH) {
    for (const b of random(SHARE_SLUG_LENGTH * 2)) {
      if (b < limit) out += ALPHABET[b % ALPHABET.length];
      if (out.length === SHARE_SLUG_LENGTH) break;
    }
  }
  return out;
}

export function isShareSlug(v: unknown): v is string {
  return typeof v === 'string' && SLUG.test(v);
}

/** 공유 주소. origin 예: https://plavel.me */
export function shareUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/+$/, '')}/t/${slug}`;
}

export type ShareSummary = { city: string | null; startDate: string | null; endDate: string | null; travelers: number | null; plan: TripPlan };

/** 미리보기·페이지 제목. 예: "도쿄 3박 4일 여행" */
export function shareTitle(s: Pick<ShareSummary, 'city' | 'startDate' | 'endDate'>): string {
  const length = s.startDate ? tripDates(s.startDate, s.endDate).split(' · ')[1] : null;
  return [s.city, length, '여행'].filter(Boolean).join(' ');
}

/** 미리보기 설명. 예: "12월 20일–23일 · 2명 · 장소 9곳. Plavel에서 짠 일정이에요." */
export function shareDescription(s: ShareSummary): string {
  const dates = s.startDate ? tripDates(s.startDate, s.endDate).split(' · ')[0] : null;
  const meta = tripMeta({ travelers: s.travelers, places: placeCount(s.plan) });
  return `${[dates, meta].filter(Boolean).join(' · ')}. Plavel에서 대화로 짠 일정이에요.`.replace(/^\. /, '');
}
