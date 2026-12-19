import type { TripPlan } from '@/lib/agent/plan';
import { tripDates, tripMeta } from './format';
import type { SavedChatMessage, TripState } from '@/lib/types';
import { placeCount, toSavedState } from './saved';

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

// ── 내 여행에 담기(5.3, docs/plan.md "내 여행에 담기") ──────────────

/** 담은 여행의 첫 대화. 일정 카드 하나와 고칠 수 있다는 안내만 둡니다(원본 대화는 가져오지 않음) */
export const COPIED_TRIP_TEXT = '공유받은 일정을 내 여행에 담았어요. 바꾸고 싶은 곳이 있으면 말씀해 주세요.';

export function copiedChat(): SavedChatMessage[] {
  return [{ role: 'ai', text: COPIED_TRIP_TEXT, plan: true }];
}

/**
 * 담은 여행에 저장할 대화 상태. 조건·뼈대는 그대로 가져와야 고칠 날만 다시 짤 수 있고,
 * 원본 사람이 붙여 넣은 영상은 가져오지 않습니다(이미 일정에 들어 있음). 단계는 일정이 나온 상태(planned)
 */
export function copiedState(s: TripState): ReturnType<typeof toSavedState> {
  return toSavedState({ ...s, phase: 'planned', videos: [] });
}
