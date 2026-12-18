/**
 * 일정 생성 (WBS 3.4). 날짜별 지역 뼈대(3.3)에 실제 장소를 채워 날짜·시간대별 일정을 만듭니다.
 *
 * 핵심 규칙: **AI는 장소를 지어내지 않는다.**
 * - 장소 후보는 코드가 모읍니다(candidates.ts): 유튜브 DB(영상 속 장소 중 카카오·구글과 연결된 곳) + 카카오·구글 검색 결과.
 * - 후보마다 짧은 번호(p1, p2…)를 붙여 AI에 주고, AI는 번호로만 고릅니다(plan-ai.ts).
 * - 여기서(normalizePlan) 후보 목록에 없는 번호는 버립니다. 그래서 일정의 모든 장소는 카카오·구글 장소 ID를 가집니다.
 * - 시간표는 AI가 정한 순서·머무는 시간을 바탕으로 코드가 이동 시간을 넣어 다시 맞춥니다(schedulePlanDay).
 * 영업시간·이동 검증과 다시 짜기는 validate.ts·plan-check.ts(3.5), 예산은 budget.ts.
 * 브라우저에서도 씁니다(타입·화면 글자). 서버 전용 코드를 넣지 마세요.
 */
import { budgetSummary, readBudgetOverride, type TripBudget } from './budget';
import type { RestWindow, TripConditions } from './conditions';
import type { PlanIssue } from './validate';
import type { DayFrame, SkeletonDay, TripSkeleton } from './skeleton';
import { distanceM, estimatedTransitLeg, FAR_FROM_M, WALK_COMPUTE_UNDER_M, walkingLeg } from '@/lib/places/geo';
import { checkOpen } from '@/lib/places/hours';
import { normalizeName } from '@/lib/places/match';
import { decodePolyline, thinPath } from '@/lib/places/polyline';
import type { OpeningHours, Place, PlaceCategory, RouteLeg, Weekday } from '@/lib/places/types';
import type { DailyWeather } from '@/lib/weather/types';
import type { TripBooking } from '@/lib/booking/links';

// ── 후보 ──────────────────────────────────────────────────

export type CandidateYoutube = {
  /** 이 장소가 나온 영상 수 */
  mentions: number;
  videoId: string;
  /** 영상 속 그 장면(초) */
  timestampSeconds: number | null;
  /** 영상에서 뽑은 메모 한 줄(첫 영상) */
  note: string | null;
  /** 여러 영상의 메모(겹치는 것 빼고 최대 YOUTUBE_NOTES_MAX개). 일정 AI가 장소 설명의 근거로 씀 */
  notes?: string[];
  /** 영상에서 말한 웨이팅·예약·시간대 같은 실용 정보 한 줄 */
  tip?: string | null;
  /** 사용자가 대화에 붙여 넣은 영상에서 찾은 곳(되도록 일정에 넣음) */
  userVideo?: boolean;
  /** 이 장소가 나온 영상들(첫 영상 포함, 최대 YOUTUBE_VIDEOS_MAX개). 장소 상세에 영상마다 링크. 제목은 정책상 저장하지 않아 ID·장면만 */
  videos?: Array<{ videoId: string; timestampSeconds: number | null }>;
};

/** 장소 상세에 링크로 보여 줄 영상 수 */
export const YOUTUBE_VIDEOS_MAX = 5;

/** 장소 설명 근거로 넘길 영상 메모 수 */
export const YOUTUBE_NOTES_MAX = 2;

const hangul = (t: string) => /[가-힣]/.test(t);

/**
 * 여러 영상의 메모·팁에서 일정 AI에 넘길 것을 고릅니다. 한국어 메모를 앞에, 긴 것(정보가 많은 것)을 먼저,
 * 다른 메모에 포함되는 짧은 메모는 뺍니다. 팁은 한국어 중 가장 긴 것 하나.
 */
export function videoNotes(notes: string[], tips: string[] = []): { note: string | null; notes: string[]; tip: string | null } {
  const sorted = [...new Set(notes.map((n) => n.trim()).filter(Boolean))].sort((a, b) => Number(hangul(b)) - Number(hangul(a)) || b.length - a.length);
  const picked: string[] = [];
  const key = (t: string) => t.replace(/[\s.,!?~·]/g, '');
  for (const n of sorted) {
    if (picked.length >= YOUTUBE_NOTES_MAX) break;
    if (picked.some((p) => key(p).includes(key(n)))) continue;
    picked.push(n.slice(0, 60));
  }
  const tip = tips.map((t) => t.trim()).filter(hangul).sort((a, b) => b.length - a.length)[0] ?? null;
  return { note: picked[0] ?? null, notes: picked, tip: tip ? tip.slice(0, 60) : null };
}

export type PlanCandidate = {
  /** AI에 보이는 번호. 예: p12 */
  id: string;
  place: Place;
  /** 이 후보가 들어온 길. 유튜브 DB가 먼저 */
  source: 'youtube' | 'search';
  /** 가장 가까운 뼈대 지역(2.5km 안). 모르면 null */
  area: string | null;
  /** 사용자가 말한 꼭 갈 곳이면 그 말 */
  mustVisit: string | null;
  youtube: CandidateYoutube | null;
  /** 영업시간을 이미 확인했는지(없으면 "방문 전 확인"이 맞음) */
  hoursChecked: boolean;
};

/** 후보를 모을 때 쓰는 중간 모양(번호 붙이기 전) */
export type RawCandidate = Omit<PlanCandidate, 'id' | 'area'> & { area?: string | null };

/** 일정에 넣지 않는 분류(숙소는 숙소 후보 단계, 교통은 이동 구간에서 따로 다룸) */
export const SKIP_CATEGORIES: PlaceCategory[] = ['숙소', '교통'];

/**
 * 체인 이름. 마지막 낱말이 지점("…점", "…店", "Branch")이면 앞 낱말 1~2개, 아니면 null(체인으로 보지 않음).
 * 예: "규카츠 모토무라 난바 미도스지점" → "규카츠 모토무라", "딘타이펑 신셩점" → "딘타이펑", "一蘭 道頓堀店" → "一蘭"
 */
export function chainKey(name: string): string | null {
  const words = name.trim().split(/\s+/);
  if (words.length < 2 || !/(점|店|branch)$/i.test(words.at(-1)!)) return null;
  return words.slice(0, Math.min(2, words.length - 1)).join(' ').toLowerCase();
}

/**
 * 같은 체인은 한 지점만 남깁니다(목록에서 먼저 나온 곳. 꼭 갈 곳·넣은 영상은 늘 남고 그 체인의 다른 지점은 뺌, 목록 맨 앞이라 먼저 셈). 3.7 검수 6번:
 * 오사카에서 "규카츠 모토무라"를 지점만 바꿔 4끼 넣었음.
 */
export function oneBranchPerChain<T extends Pick<PlanCandidate, 'place' | 'mustVisit' | 'youtube'>>(cands: T[]): T[] {
  const seen = new Set<string>();
  return cands.filter((x) => {
    const key = chainKey(x.place.name);
    if (!key) return true;
    const keep = Boolean(x.mustVisit || x.youtube?.userVideo) || !seen.has(key);
    seen.add(key);
    return keep;
  });
}

/**
 * 식당 메뉴 이름(같은 메뉴 겹침 확인용, 3.7 검수 6번 뒤). 이름·카카오 분류에서 대표 메뉴 낱말을 찾고, 없으면 구글 primaryType.
 * 한식·일식 같은 넓은 분류나 모르는 곳은 null(겹침으로 보지 않음). 오사카에서 다른 가게 규카츠를 3끼 넣던 문제.
 */
const MENU_WORDS: Array<[string, RegExp]> = [
  ['규카츠', /규카츠|규까스|규가츠|gyukatsu|牛かつ/i],
  ['돈카츠', /돈카츠|돈까스|돈가스|tonkatsu|とんかつ/i],
  ['쿠시카츠', /쿠시카츠|kushikatsu|串カツ/i],
  ['라멘', /라멘|ramen|ラーメン|拉麺/i],
  ['스시', /스시|초밥|sushi|寿司|鮨/i],
  ['오코노미야키', /오코노미야키|okonomiyaki|お好み焼/i],
  ['타코야키', /타코야키|takoyaki|たこ焼/i],
  ['우동', /우동|udon|うどん/i],
  ['소바', /소바|soba(?!\w)|そば|蕎麦/i],
  ['야키니쿠', /야키니쿠|yakiniku|焼肉/i],
  ['장어', /장어|우나기|히츠마부시|unagi|うなぎ|鰻/i],
  ['텐동', /텐동|덴뿌라|텐푸라|tempura|天丼|天ぷら/i],
  ['소롱포', /샤오롱바오|소롱포|소룡포|xiaolongbao|小籠包/i],
  ['우육면', /우육면|beef noodle|牛肉麵/i],
  ['훠궈', /훠궈|hot ?pot|火鍋/i],
  ['쌀국수', /쌀국수|\bph[oở]\b/i],
  ['반미', /반미|b[aá]nh m[iì]/i],
  ['분짜', /분짜|b[uú]n ch[aả]/i],
  ['흑돼지', /흑돼지/],
  ['고기국수', /고기국수/],
  ['돼지국밥', /돼지국밥/],
  ['밀면', /밀면/],
  ['해장국', /해장국/],
  ['갈치', /갈치/],
  ['회', /횟집|회센터|물회/],
  ['버거', /버거|burger/i],
  ['피자', /피자|pizza|pizzeria/i],
  ['크레페', /크레페|크레프|cr[eê]pe/i],
];
const GOOGLE_MENU: Record<string, string> = {
  ramen_restaurant: '라멘', sushi_restaurant: '스시', hamburger_restaurant: '버거', pizza_restaurant: '피자', steak_house: '스테이크',
};
export function menuKey(p: Pick<Place, 'name' | 'category' | 'categoryDetail' | 'provider'>): string | null {
  if (p.category !== '식당') return null;
  const text = `${p.name} ${p.provider === 'kakao' ? (p.categoryDetail ?? '') : ''}`;
  for (const [key, re] of MENU_WORDS) if (re.test(text)) return key;
  return (p.provider === 'google' && p.categoryDetail && GOOGLE_MENU[p.categoryDetail]) || null;
}

/** 밤에 가는 곳을 둘 수 있는 가장 이른 시각(분, 17:00) */
export const NIGHT_FROM = 17 * 60;
const NIGHT_WORDS = /야시장|night ?market|夜市|ch[ợo] đ[êe]m|야경|night ?view|夜景|lantern|랜턴|소원등|루프탑|rooftop|\bbar\b|\bpub\b|이자카야|izakaya|居酒屋|술집/i;
const NIGHT_GOOGLE = new Set(['bar', 'pub', 'night_club', 'wine_bar', 'cocktail_bar', 'karaoke']);
/**
 * 밤에 가야 하는 곳(야시장·야경·등불 배·바·술집). 이름·카카오 분류·구글 primaryType으로 봄.
 * 호이안 야시장을 오전 10시 45분에 넣던 문제(3.7 검수 7번)
 */
export function nightOnly(p: Pick<Place, 'name' | 'provider' | 'categoryDetail'>): boolean {
  if (p.provider === 'google' && p.categoryDetail && NIGHT_GOOGLE.has(p.categoryDetail)) return true;
  return NIGHT_WORDS.test(`${p.name} ${p.provider === 'kakao' ? (p.categoryDetail ?? '') : ''}`);
}

const OPEN_AIR_WORDS = /(해수욕장|해변|비치|공원|거리|골목|마을|해안도로|해안|오름|둘레길|올레|포구|방파제|대교|다리|광장|계곡|폭포|숲길|숲|호수|강변|등대|산책로|beach|park|street|bridge|plaza|square)$/i;
const OPEN_AIR_GOOGLE = new Set(['beach', 'park', 'national_park', 'state_park', 'city_park', 'plaza', 'hiking_area', 'bridge', 'scenic_spot', 'neighborhood']);
/**
 * 문이 없는 야외 장소(해변·공원·거리·마을·오름 등). 영업시간이 따로 없어 "방문 전 확인"을 붙이지 않음.
 * 국내 부산 일정 11곳 중 10곳에 "방문 전 확인"이 붙던 문제(광안리해수욕장·전포카페거리 등, 3.7 검수 11번). 시장·전망대·정원은 시간이 있어 빼지 않음
 */
export function openAir(p: Pick<Place, 'name' | 'provider' | 'category' | 'categoryDetail'>): boolean {
  if (p.category !== '관광지') return false;
  if (p.provider === 'google' && p.categoryDetail && OPEN_AIR_GOOGLE.has(p.categoryDetail)) return true;
  const last = p.provider === 'kakao' && p.categoryDetail?.includes('>') ? p.categoryDetail.split('>').pop()!.trim() : '';
  return OPEN_AIR_WORDS.test(p.name.replace(/\s*\(.*\)$/, '').trim()) || (last !== '' && OPEN_AIR_WORDS.test(last));
}

/** 같은 곳으로 보는 거리(카카오·구글 좌표는 입구·건물 중심 차이로 수십 m 어긋남) */
const SAME_PLACE_M = 200;
/** 부속 장소로 보는 거리(큰 절·공원 안) */
const PART_OF_M = 800;

const keyOf = (p: Place) => `${p.provider}:${p.providerPlaceId}`;

function samePlace(a: Place, b: Place) {
  if (keyOf(a) === keyOf(b)) return true;
  if (distanceM(a.location, b.location) > SAME_PLACE_M) return false;
  const x = normalizeName(a.name);
  const y = normalizeName(b.name);
  return x === y || (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x)));
}

/**
 * 여러 길로 모은 후보를 합칩니다. 같은 곳은 하나로(유튜브 정보·꼭 갈 곳 표시·영업시간은 있는 쪽을 살림),
 * 일정에 안 넣는 분류는 빼고, 좌표가 없는 곳은 뺍니다. 번호는 꼭 갈 곳 → 유튜브(많이 나온 순) → 검색 순.
 */
export function mergeCandidates(raws: RawCandidate[], areaCenters: Array<{ area: string; center: Place['location'] }> = []): PlanCandidate[] {
  const out: RawCandidate[] = [];
  for (const r of raws) {
    if (SKIP_CATEGORIES.includes(r.place.category) && !r.mustVisit) continue;
    if (!Number.isFinite(r.place.location.lat) || !Number.isFinite(r.place.location.lng)) continue;
    if (r.place.location.lat === 0 && r.place.location.lng === 0) continue;
    const same = out.find((o) => samePlace(o.place, r.place));
    if (!same) {
      out.push({ ...r });
      continue;
    }
    // 검색 결과(구글 full)가 평점·영업시간을 더 많이 갖고 있으면 그 장소 정보로
    if (!same.place.openingHours && r.place.openingHours) same.place = { ...same.place, openingHours: r.place.openingHours };
    if (same.place.rating == null && r.place.rating != null) same.place = { ...same.place, rating: r.place.rating, ratingCount: r.place.ratingCount };
    if (!same.place.priceRange && r.place.priceRange) same.place = { ...same.place, priceRange: r.place.priceRange, priceLevel: same.place.priceLevel ?? r.place.priceLevel };
    const prevYoutube = same.youtube;
    if (!same.youtube && r.youtube) same.youtube = r.youtube;
    if (same.youtube && r.youtube && r.youtube.mentions > same.youtube.mentions) same.youtube = { ...r.youtube, userVideo: same.youtube.userVideo || r.youtube.userVideo };
    // 사용자가 넣은 영상이면 그 영상을 출처로(다른 영상 수는 유지)
    if (same.youtube && r.youtube?.userVideo && !same.youtube.userVideo) same.youtube = { ...r.youtube, mentions: Math.max(same.youtube.mentions, r.youtube.mentions) };
    // 두 쪽 영상 목록을 합침(지금 출처 영상이 맨 앞)
    if (same.youtube && r.youtube && r.youtube !== same.youtube) same.youtube = { ...same.youtube, videos: mergeVideos(same.youtube, r.youtube) };
    // 두 쪽 영상 메모·팁을 모음(출처를 바꿔도 앞 후보의 메모가 남게)
    if (prevYoutube && r.youtube) {
      const notes = videoNotes([...(prevYoutube.notes ?? []), ...(r.youtube.notes ?? [])], [prevYoutube.tip, r.youtube.tip].filter((t): t is string => !!t));
      if (notes.notes.length || notes.tip) same.youtube = { ...same.youtube!, ...notes };
    }
    if (same.youtube) same.source = 'youtube';
    same.mustVisit ??= r.mustVisit;
    same.hoursChecked ||= r.hoursChecked;
    same.area ??= r.area ?? null;
  }
  // "불국사 다보탑"·"불국사 백운교"처럼 큰 장소 안의 부속 장소는 큰 장소 하나로(하루가 한 절 안 구경으로 채워지지 않게)
  const parentOf = (c: RawCandidate) =>
    out.find((o) => o !== c && o.place.name.length >= 2 && c.place.name.startsWith(`${o.place.name} `) && distanceM(o.place.location, c.place.location) <= PART_OF_M);
  for (const c of [...out]) {
    const parent = parentOf(c);
    if (!parent || c.mustVisit) continue;
    if (!parent.youtube && c.youtube) parent.youtube = c.youtube;
    out.splice(out.indexOf(c), 1);
  }
  const rank = (c: RawCandidate) => (c.mustVisit ? 0 : c.youtube?.userVideo ? 1 : c.youtube ? 2 : 3);
  out.sort((a, b) => rank(a) - rank(b) || (b.youtube?.mentions ?? 0) - (a.youtube?.mentions ?? 0));
  return out.map((c, i) => ({ ...c, id: `p${i + 1}`, area: nearestArea(c.place.location, areaCenters) ?? ownArea(c, areaCenters) }));
}

/** 이 거리보다 먼 곳에는 검색할 때 붙은 지역 이름을 남기지 않음("바나힐 맛집" 결과가 다낭 시내였음, 3.7 검수 7번) */
export const AREA_LABEL_M = 5000;

/** 검색할 때 붙은 지역 이름. 그 지역 중심을 알고 거기서 멀면 null */
function ownArea(c: Pick<RawCandidate, 'place' | 'area'>, centers: Array<{ area: string; center: Place['location'] }>): string | null {
  if (!c.area) return null;
  const own = centers.find((x) => x.area === c.area);
  return own && distanceM(c.place.location, own.center) > AREA_LABEL_M ? null : c.area;
}

/**
 * 지역 중심 바로잡기. 해외는 "지역 맛집" 결과의 가운데를 중심으로 쓰는데, 바나힐처럼 산 위·외곽 지역은 결과가 시내 식당이라 중심이 시내로 잡힘.
 * 이름이 그 지역과 같은 후보(꼭 갈 곳 등)가 있고 거기서 3km 넘게 떨어졌으면 그 후보 위치를 중심으로 씀(3.7 검수 7번)
 */
export function placeAreaCenters(centers: Array<{ area: string; center: Place['location'] }>, known: Array<Pick<RawCandidate, 'place' | 'mustVisit'>>): Array<{ area: string; center: Place['location'] }> {
  return centers.map((x) => {
    if (normalizeName(x.area).length < 2) return x;
    const hit = known.find((k) => (k.mustVisit && sameName(k.mustVisit, x.area)) || sameName(k.place.name, x.area));
    return hit && distanceM(hit.place.location, x.center) > 3000 ? { area: x.area, center: hit.place.location } : x;
  });
}

/** 2.5km 안의 가장 가까운 뼈대 지역 */
export function nearestArea(at: Place['location'], centers: Array<{ area: string; center: Place['location'] }>, maxM = 2500): string | null {
  let best: { area: string; d: number } | null = null;
  for (const c of centers) {
    const d = distanceM(at, c.center);
    if (d <= maxM && (!best || d < best.d)) best = { area: c.area, d };
  }
  return best?.area ?? null;
}

// ── 결과 모양 ─────────────────────────────────────────────

export type HoursCheck = 'open' | 'closed' | 'unknown';

/**
 * 방문 시각의 영업 여부. 해변·공원·거리처럼 문이 없는 곳은 영업시간을 모르거나 원문만 있어도(TourAPI "상시 개방" 글 등)
 * "방문 전 확인"을 붙이지 않음(3.7 검수 11번). 쉬는 날·시간 밖(closed)은 그대로
 */
export function hoursFor(place: Place, weekday: Weekday, start: number, end: number): HoursCheck {
  const h = checkOpen(place.openingHours, weekday, start, end);
  return h === 'unknown' && openAir(place) ? 'open' : h;
}

/** 이동 한 구간(화면용으로 줄인 것) */
export type PlanLeg = {
  mode: RouteLeg['mode'];
  durationMin: number;
  distanceM: number;
  /** 예: "지하철 2호선", "택시" */
  line: string | null;
  fare: RouteLeg['fare'];
  /** kakao·google: 경로 API 값, computed: 1km 미만 도보 계산, estimate: 추정 */
  source: RouteLeg['source'];
  mapUrl: string | null;
  /**
   * 지도에 그릴 선([lng, lat] 목록, 4.2). 경로 API가 준 선만 담고, 계산·추정 구간은 null(지도는 두 장소를 점선으로 이음).
   * 약관상 DB에 저장하지 않음(저장할 땐 withoutRoutePaths)
   */
  path?: Array<[number, number]> | null;
};

export type PlanItem = {
  /** 후보 번호(p12). 같은 일정 안에서만 뜻이 있음 */
  candidateId: string;
  place: Place;
  start: string;
  end: string;
  minutes: number;
  /** 고른 이유 한 줄(AI). 사용자 조건·영상 근거와 이어서 */
  why: string;
  /** 거기서 하는 것 한 줄(AI, 영상 메모 근거). 결과 카드에 보임. 예전 일정·코드가 넣은 곳은 없음 */
  does?: string;
  /** 웨이팅·예약·시간대 같은 팁 한 줄(AI, 영상 팁 근거). 없으면 없음 */
  tip?: string;
  /** 유튜브 출처(영상 링크는 youtubeUrl) */
  youtube: (CandidateYoutube & { url: string }) | null;
  mustVisit: string | null;
  /** 방문 시각이 영업시간 안인지. unknown이면 화면에 "방문 전 확인" */
  hours: HoursCheck;
  /** 영업시간을 이미 찾아봤는지(수정 때 다시 조회하지 않음) */
  hoursChecked: boolean;
  /** 다음 장소까지 이동. 마지막 장소면 null */
  legToNext: PlanLeg | null;
};

/**
 * 날마다 일정이 시작·끝나는 곳(3.7 검수 5번). 첫날은 도착한 공항·역, 마지막 날은 떠나는 공항·역, 나머지는 숙소 지역.
 * 숙소는 아직 고른 숙소가 없어 숙소 지역의 가운데 좌표라 구간은 대략값입니다.
 */
export type PlanAnchor = { kind: 'arrive' | 'depart' | 'lodging'; name: string; location: Place['location'] };
export type TripAnchors = { arrive: PlanAnchor | null; depart: PlanAnchor | null; lodging: PlanAnchor | null };
/** 기준점 ↔ 그날 첫·마지막 장소 구간 */
export type AnchorLeg = {
  kind: PlanAnchor['kind'];
  name: string;
  leg: PlanLeg;
  /** 처음 해외여행이면 도착 공항 구간 아래 안내 한 줄(firstTripTip) */
  tip?: string | null;
};

/** 나라별 교통카드 이름(공항에서 사서 바로 씀) */
const TRANSIT_CARD: Record<string, string> = { JP: '스이카·이코카', TW: '이지카드', HK: '옥토퍼스 카드', SG: 'EZ-Link 카드', TH: '래빗 카드', FR: '나비고 이지', GB: '오이스터 카드' };

/** 메모에 처음 해외여행이라는 말이 있는지 */
export const firstTrip = (notes: string[]) => notes.some((n) => /첫\s*해외|해외\s*(여행)?\s*처음|처음\s*(가는\s*)?해외/.test(n));

/**
 * 처음 해외여행인 사람을 위한 첫날 공항 → 시내 안내(코드가 아는 사실만: 구간 수단·노선·시간, 나라별 교통카드). 3.7 검수 11번: O4 "첫 해외여행" 안내가 없었음.
 * 예: "처음이면 공항에서 유심·eSIM과 환전을 먼저 챙기고, 이지카드를 사서 Airport MRT 타고 첫 장소까지 약 50분이에요."
 */
export function firstTripTip(leg: PlanLeg, country: string | null | undefined): string {
  const card = country ? TRANSIT_CARD[country] : undefined;
  const ride = leg.mode === 'transit'
    ? `${card ? `${card}를 사서 ` : ''}${leg.line ?? '대중교통'} 타고 `
    : leg.mode === 'drive'
      ? `${leg.line ?? '택시'} 타고 `
      : '';
  return `처음이면 공항에서 유심·eSIM과 환전을 먼저 챙기고, ${ride}첫 장소까지 약 ${leg.durationMin}분이에요.`;
}

export type PlanDay = DayFrame & {
  areas: string[];
  theme: string;
  /** 이날을 이렇게 짠 이유 1~2문장(AI, 지역을 묶은 까닭·순서). 날짜 탭 아래에 보임 */
  point?: string;
  items: PlanItem[];
  /** 그날 시작하는 곳(공항·역·숙소) → 첫 장소. 기준점을 모르면 없음 */
  fromAnchor?: AnchorLeg | null;
  /** 마지막 장소 → 그날 끝나는 곳(숙소·공항·역) */
  toAnchor?: AnchorLeg | null;
};

/**
 * 날마다 시작·끝 기준점. 첫날(이동만이 아니면) 도착 공항·역에서 시작, 마지막 날 떠나는 공항·역에서 끝.
 * 밤 비행기 여행(첫날·마지막 날이 이동만)은 도착한 다음 날 숙소에서 시작하고, "밤에 공항으로" 가는 날이 공항에서 끝납니다.
 * 그 밖의 시작·끝은 숙소. 기준점이 없으면 null.
 */
export function dayAnchors(frames: Array<Pick<DayFrame, 'day' | 'kind' | 'note'>>, a: TripAnchors): Map<number, { start: PlanAnchor | null; end: PlanAnchor | null }> {
  const out = new Map<number, { start: PlanAnchor | null; end: PlanAnchor | null }>();
  if (!frames.length) return out;
  const firstDay = frames[0].kind !== 'travel' ? frames[0].day : null;
  const last = frames.at(-1)!;
  const beforeLast = frames.at(-2);
  const departDay = last.kind !== 'travel' ? last.day : beforeLast && beforeLast.kind !== 'travel' && beforeLast.note.includes('밤에 공항으로') ? beforeLast.day : null;
  for (const f of frames) {
    if (f.kind === 'travel') continue;
    out.set(f.day, {
      start: f.day === firstDay ? a.arrive ?? a.lodging : a.lodging,
      end: f.day === departDay ? a.depart ?? a.lodging : a.lodging,
    });
  }
  return out;
}

export type TripPlan = {
  days: PlanDay[];
  lodging: TripSkeleton['lodging'];
  /** 지도에서 찾지 못해 넣지 못한 꼭 갈 곳 */
  missingMustVisit: string[];
  /** 만든 과정 숫자(로그·검수용) */
  stats: PlanStats;
  /** 코드 검증 결과(3.5, validate.ts·plan-check.ts) */
  checks: PlanChecks;
  /** 1인 예산 추정(3.5, budget.ts). 도시를 모르면 null */
  budget: TripBudget | null;
  /** 공항·역·숙소 위치(3.7). 수정할 때 다시 찾지 않고 씀. 예전 일정엔 없음 */
  anchors?: TripAnchors;
  /**
   * 날짜(YYYY-MM-DD)별 날씨(4.3). 예보 범위(국내 10일·해외 5일) 안이고 받은 날만 들어 있음.
   * 일정을 만들 때 받고, 수정은 그대로 씀. 예전 일정엔 없음
   */
  weather?: Record<string, DailyWeather>;
  /**
   * 예약 탭(4.5) 검색 링크. 조건·숙소 지역으로 서버가 만들고(`tripBooking`), 대화 차례마다 다시 만듦(화면이 보낸 값은 안 씀).
   * 예전 일정엔 없음
   */
  booking?: TripBooking;
};

/** 코드 검증과 다시 짜기 결과 */
export type PlanChecks = {
  /** 처음 짠 일정에서 나온 문제 수 */
  found: number;
  /** 문제 때문에 다시 짠 날(다시 짜지 않았으면 []) */
  rewritten: number[];
  /** 다시 짜도 영업시간 밖이라 코드가 뺀 곳 */
  removed: string[];
  /** 다시 짜도 이동이 기준을 넘어 코드가 뺀 곳(이동을 가장 많이 늘리던 곳부터, 꼭 갈 곳 제외) */
  trimmed: string[];
  /** 90분 넘게 빈 시간을 코드가 가까운 후보로 채운 곳(3.7). 예전 일정엔 없음 */
  filled?: string[];
  /** 같은 메뉴가 겹쳐 코드가 가까운 다른 메뉴 식당으로 바꾼 곳("앞 → 새 곳"). 예전 일정엔 없음 */
  swapped?: string[];
  /** 빼면 빈 날이 돼서 그 시각에 여는 가까운 곳으로 바꾼 영업시간 밖 장소("앞 → 새 곳"). 예전 일정엔 없음 */
  replaced?: string[];
  /** 낮에 들어간 야시장·야경·바를 그날 저녁으로 옮긴 곳. 예전 일정엔 없음 */
  moved?: string[];
  /** 다시 짠 결과를 쓰지 않은 까닭(검수용). 안 짰거나 받아들였으면 null */
  rejected: string | null;
  /** 남은 문제(꼭 갈 곳이 쉬는 날뿐인 경우, 먼 꼭 갈 곳 이동 등). 화면에 알림 */
  issues: PlanIssue[];
};

export type PlanStats = {
  candidates: number;
  youtubeCandidates: number;
  /** AI가 후보 목록에 없는 번호를 써서 버린 수(지어낸 장소). 일정에는 0개만 남음 */
  droppedUnknown: number;
  /** 같은 곳을 두 번 넣어 뺀 수 */
  droppedDuplicate: number;
  /** 그날 쓸 수 있는 시간 안에 안 들어가 뺀 수 */
  droppedOvertime: number;
  calls: { kakao: number; google: number; tourApi: number; routes: number };
  ms: { candidates: number; ai: number; routes: number; /** 검증·다시 짜기 */ check: number; total: number };
};

// ── AI 답 맞추기 ──────────────────────────────────────────

/** AI가 돌려주는 모양 */
export type PlanDraft = {
  days: Array<{ day: number; point?: string; items: Array<{ id: string; start: string; minutes: number; does?: string; why: string; tip?: string }> }>;
  reply: string;
  /** 새 일정만: 이렇게 짠 이유(조건 → 결정) 2~4줄 */
  reasons?: string[];
  /** 새 일정만: 꼭 챙길 곳(후보 번호와 이유) */
  highlights?: Array<{ id: string; why: string }>;
};

/** 분류별 기본 머무는 시간(분) */
const DEFAULT_MINUTES: Record<PlaceCategory, number> = { 관광지: 90, 식당: 60, 카페: 45, 쇼핑: 60, 숙소: 30, 교통: 20, 기타: 60 };

export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toTime = (m: number) => {
  const c = Math.max(0, Math.min(Math.round(m), 24 * 60 - 1));
  return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
};
/** 새 일정 답장의 재료(AI): 짠 방식 요약, 이렇게 짠 이유, 꼭 챙길 곳(후보 번호) */
export type PlanReplyParts = { summary: string; reasons?: unknown; highlights?: unknown };

/**
 * 새 일정 답장(마크다운)을 만듭니다. 코스를 나열하지 않고 "왜 이렇게 짰는지"만:
 * 요약 → 이렇게 짠 이유(AI, 최대 4줄) → 여행 구성 표(날짜·지역·이날의 핵심 = 최종 일정의 point) → 꼭 챙길 곳(AI가 고른 번호 중 최종 일정에 남은 곳, 최대 3곳) → 예산(1인, budgetSummary).
 * 날마다·꼭 챙길 곳을 최종 일정에서 모으므로 검수가 빼거나 바꾼 곳이 남지 않습니다.
 */
export function composePlanReply(parts: PlanReplyParts, days: Array<Pick<PlanDay, 'day' | 'date' | 'weekday' | 'kind' | 'areas' | 'theme' | 'point'> & { items: Array<Pick<PlanItem, 'candidateId' | 'place'>> }>, budget?: TripBudget | null): string {
  const line = (t: unknown, max: number) => (typeof t === 'string' ? t.replace(/^\s*[-•·]\s*/, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const reasons = (Array.isArray(parts.reasons) ? parts.reasons : []).map((r) => line(r, 120)).filter(Boolean).slice(0, 4);
  // 여행 구성 표: 날마다 한 줄(이동만 하는 날 포함). 핵심은 point, 없으면 theme
  const cell = (t: string) => t.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
  const core = (d: (typeof days)[number]) => (d.kind === 'travel' ? '이동하는 날이에요' : d.point?.trim() || d.theme?.trim() || '');
  const perDay = days.some((d) => core(d) && d.kind !== 'travel')
    ? [
        '| 날짜 | 지역 | 이날의 핵심 |',
        '| --- | --- | --- |',
        ...days.map((d) => `| **${d.day}일차** ${md(d.date)}(${d.weekday}) | ${cell(d.areas.join('·') || '-')} | ${cell(core(d) || '-')} |`),
      ]
    : [];
  const byId = new Map(days.flatMap((d) => d.items.map((i) => [i.candidateId, i] as const)));
  const seen = new Set<string>();
  const highlights = (Array.isArray(parts.highlights) ? parts.highlights : [])
    .map((h) => {
      const x = h as { id?: unknown; why?: unknown };
      const it = typeof x?.id === 'string' ? byId.get(x.id.trim()) : undefined;
      if (!it || !it.place.name || seen.has(it.candidateId)) return null;
      seen.add(it.candidateId);
      const why = line(x.why, 80);
      return `- **${it.place.name}**${why ? ` — ${why}` : ''}`;
    })
    .filter((x): x is string => Boolean(x))
    .slice(0, 3);
  return [
    parts.summary.trim(),
    reasons.length ? ['### 이렇게 짠 이유', ...reasons.map((r) => `- ${r}`)].join('\n') : null,
    perDay.length ? ['### 여행 구성', ...perDay].join('\n') : null,
    highlights.length ? ['### 이번 여행에서 꼭 챙길 곳', ...highlights].join('\n') : null,
    budget?.lines.length ? budgetSummary(budget) : null,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** AI가 준 글을 다듬음. 문자열이 아니면 빈 글 */
const text = (t: unknown, max: number) => (typeof t === 'string' ? t.trim().slice(0, max) : '');
const isTime = (t: unknown): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** 고른 장소 하나(시간표 맞추기 전) */
export type DraftItem = { candidate: PlanCandidate; start: number; minutes: number; why: string; does?: string; tip?: string };

/** 일정에 이미 있는 장소의 설명(why·does·tip)을 다시 맞출 때 그대로 넘김 */
export const itemText = (it: Pick<PlanItem, 'why' | 'does' | 'tip'>): Pick<DraftItem, 'why' | 'does' | 'tip'> => ({
  why: it.why,
  ...(it.does ? { does: it.does } : {}),
  ...(it.tip ? { tip: it.tip } : {}),
});

export type NormalizedDraft = {
  /** frame.point: 그날 설명(AI). 시간표를 맞춘 뒤에도 frame을 펼쳐서 PlanDay에 그대로 감 */
  days: Array<{ frame: SkeletonDay & { point?: string }; items: DraftItem[] }>;
  missingMustVisit: string[];
  droppedUnknown: number;
  droppedDuplicate: number;
};

/** 꼭 갈 곳 이름이 같은지(띄어쓰기·"박물관" 같은 꼬리 차이는 봐줌) */
export const sameName = (a: string, b: string) => {
  const x = normalizeName(a);
  const y = normalizeName(b);
  return x === y || x.includes(y) || y.includes(x);
};

/**
 * AI 초안을 후보 목록·뼈대에 맞춥니다.
 * - 후보 목록에 없는 번호는 버림(droppedUnknown). 같은 곳을 두 번 넣으면 뒤엣것을 버림
 * - 이동만 하는 날은 비움. 시각이 이상하면 앞 장소 뒤로, 머무는 시간은 20~240분
 * - 꼭 갈 곳 후보를 AI가 빠뜨렸으면 뼈대에서 그 꼭 갈 곳을 넣은 날 끝에 붙임
 * - 꼭 갈 곳이 지역 이름(예: 교토)이면 그날 지역에 있으면 들어간 것으로 봄
 */
export function normalizePlan(draft: PlanDraft, skeleton: TripSkeleton, candidates: PlanCandidate[], c: Pick<TripConditions, 'mustVisit'>): NormalizedDraft {
  const byId = new Map(candidates.map((x) => [x.id, x]));
  const byDay = new Map((Array.isArray(draft?.days) ? draft.days : []).map((d) => [Number(d?.day), d]));
  const used = new Set<string>();
  let droppedUnknown = 0;
  let droppedDuplicate = 0;

  const days = skeleton.days.map((frame) => {
    const items: DraftItem[] = [];
    if (frame.kind === 'travel' || !frame.start || !frame.end) return { frame: frame as SkeletonDay & { point?: string }, items };
    const raw = byDay.get(frame.day)?.items;
    let cursor = toMin(frame.start);
    for (const it of Array.isArray(raw) ? raw : []) {
      const id = typeof it?.id === 'string' ? it.id.trim() : '';
      const cand = byId.get(id);
      if (!cand) {
        droppedUnknown++;
        continue;
      }
      if (used.has(cand.id)) {
        droppedDuplicate++;
        continue;
      }
      used.add(cand.id);
      const asked = Number.isFinite(Number(it.minutes)) && Number(it.minutes) > 0
        ? Math.min(240, Math.max(20, Math.round(Number(it.minutes))))
        : DEFAULT_MINUTES[cand.place.category];
      // 놀이공원·수족관은 최소 머무는 시간까지 늘림(AI가 메이즈랜드를 52분으로 넣던 문제, 3.7 검수). 뒤 장소는 시간표가 미룸
      const minutes = Math.max(asked, minStayMin(cand.place) ?? 0);
      const start = isTime(it.start) ? Math.max(toMin(it.start), toMin(frame.start)) : cursor;
      cursor = start + minutes;
      items.push({ candidate: cand, start, minutes, why: text(it.why, 80), ...(text(it.does, 60) ? { does: text(it.does, 60) } : {}), ...(text(it.tip, 80) ? { tip: text(it.tip, 80) } : {}) });
    }
    items.sort((a, b) => a.start - b.start);
    const point = text(byDay.get(frame.day)?.point, 200);
    return { frame: point ? { ...frame, point } : frame, items };
  });

  // 꼭 갈 곳 후보를 AI가 빠뜨렸으면 뼈대가 정한 날 끝에 붙임(시간이 모자라면 schedule이 알려 줌)
  const missingMustVisit: string[] = [];
  for (const m of c.mustVisit) {
    const inPlan = days.some((d) => d.items.some((i) => i.candidate.mustVisit && sameName(i.candidate.mustVisit, m)));
    if (inPlan) continue;
    const asArea = days.some((d) => d.frame.areas.some((a) => sameName(a, m)));
    const cand = candidates.find((x) => x.mustVisit && sameName(x.mustVisit, m) && !used.has(x.id));
    const target = days.find((d) => d.frame.mustVisit.some((x) => sameName(x, m))) ?? days.find((d) => d.frame.kind === 'full');
    if (cand && target && target.frame.kind !== 'travel') {
      used.add(cand.id);
      const last = target.items.at(-1);
      target.items.push({
        candidate: cand,
        start: last ? last.start + last.minutes : toMin(target.frame.start!),
        minutes: DEFAULT_MINUTES[cand.place.category],
        why: '꼭 가고 싶다고 하신 곳',
      });
      continue;
    }
    if (!asArea) missingMustVisit.push(m);
  }
  return { days, missingMustVisit, droppedUnknown, droppedDuplicate };
}

// ── 시간표 ────────────────────────────────────────────────

/** 이동 구간을 화면용으로 줄입니다. carLabel: 렌터카 여행이면 "렌터카"(구글 차량 경로는 기본이 "택시") */
export function toPlanLeg(leg: RouteLeg, carLabel?: string): PlanLeg {
  const rides = leg.steps.filter((s) => s.mode !== 'walk');
  // 카카오는 한 구간에 탈 수 있는 노선을 "급행 1003, 일반 307"처럼 모두 주므로 첫 노선만, "일반 " 꼬리표는 뗌
  const lineOf = (l: string | null | undefined) => l?.split(',')[0].replace(/^일반\s+/, '').trim() || null;
  const line = leg.mode === 'drive'
    ? carLabel ?? rides[0]?.line ?? '차량'
    : rides.map((s) => lineOf(s.line)).filter(Boolean).slice(0, 2).join(' → ') || null;
  return {
    mode: leg.mode,
    durationMin: Math.max(1, Math.round(leg.durationSec / 60)),
    distanceM: leg.distanceM,
    line,
    fare: leg.fare ?? null,
    source: leg.source,
    mapUrl: leg.mapUrl ?? null,
    path: routePath(leg),
  };
}

/** 경로 API가 준 선(카카오 점 목록, 구글 encoded polyline)을 [lng, lat] 목록으로. 없으면 null */
function routePath(leg: RouteLeg): Array<[number, number]> | null {
  if (leg.source !== 'kakao' && leg.source !== 'google') return null;
  const points = leg.path?.length ? leg.path : leg.encodedPolyline ? decodePolyline(leg.encodedPolyline) : [];
  return points.length >= 2 ? thinPath(points) : null;
}

/** 일정을 DB에 저장하기 전에 경로 선을 뺍니다(카카오 경로 결과·구글 경로 선은 저장하지 않음, CLAUDE.md) */
export function withoutRoutePaths(plan: TripPlan): TripPlan {
  return {
    ...plan,
    days: plan.days.map((d) => ({
      ...d,
      items: d.items.map((it) => (it.legToNext?.path ? { ...it, legToNext: { ...it.legToNext, path: null } } : it)),
    })),
  };
}

/** 경로 API 없이 쓰는 대략값(구간을 다시 이을 때). 1km 미만 도보, 차로 다니면 시속 30km(10km 넘는 몫은 60km), 아니면 대중교통 추정 */
export function roughLeg(a: Place['location'], b: Place['location'], byCar: boolean): RouteLeg {
  const d = distanceM(a, b);
  if (d < WALK_COMPUTE_UNDER_M) return walkingLeg(a, b, 'computed');
  if (byCar) {
    const dist = Math.round(d * 1.4);
    // 10km까지 시내 시속 30km, 넘는 몫은 고속도로·국도 시속 60km(오키나와 온나손 → 츄라우미가 83분으로 나오던 것)
    const t = Math.round(300 + Math.min(dist, FAR_FROM_M) / (30_000 / 3600) + Math.max(0, dist - FAR_FROM_M) / (60_000 / 3600));
    return { mode: 'drive', durationSec: t, distanceM: dist, fare: null, transfers: 0, steps: [{ mode: 'car', line: '차량', durationSec: t, distanceM: dist }], source: 'estimate' };
  }
  return estimatedTransitLeg(a, b);
}

export const legKey = (a: PlanCandidate, b: PlanCandidate) => `${a.id}>${b.id}`;

/**
 * 하루 시간표 맞추기. AI가 정한 순서와 원하는 시작 시각을 지키되, 앞 장소가 끝나고 이동한 뒤로 미룹니다.
 * 그날 끝 시각을 넘는 장소는 뺍니다(꼭 갈 곳은 남기고 dropped에 안 셈). 빠진 장소 때문에 새로 이어진 구간은 대략값으로 잇습니다.
 */
export function schedulePlanDay(
  frame: Pick<DayFrame, 'start' | 'end'> & { /** 있으면 영업시간에 맞춰 여는 시각까지 기다리거나 닫기 전에 나옴 */ date?: string },
  items: DraftItem[],
  legs: Map<string, RouteLeg>,
  opts: { byCar: boolean; /** 매일 비워 둘 시간(낮잠). 장소에 머물지 않고 뒤로 미룸(이동은 차 안 낮잠으로 둠) */ rest?: RestWindow[] },
): { items: Array<DraftItem & { end: number; legToNext: RouteLeg | null }>; dropped: number } {
  if (!frame.start || !frame.end || !items.length) return { items: [], dropped: 0 };
  const dayEnd = toMin(frame.end);
  const weekday = frame.date ? (new Date(`${frame.date}T00:00:00Z`).getUTCDay() as Weekday) : null;
  const kept: Array<DraftItem & { end: number; legToNext: RouteLeg | null }> = [];
  let dropped = 0;
  let free = toMin(frame.start);
  for (const it of items) {
    const prev = kept.at(-1);
    const leg = prev ? legs.get(legKey(prev.candidate, it.candidate)) ?? roughLeg(prev.candidate.place.location, it.candidate.place.location, opts.byCar) : null;
    const arrive = free + (leg ? Math.ceil(leg.durationSec / 60) : 0);
    // 영업시간을 알면: 곧 열면 여는 시각까지 기다리고, 닫는 시각 전에 나오게 머무는 시간을 줄임(3.5)
    // 미뤄서 그날 끝 시각 안에 못 들어가면 원래 시각 그대로(검증이 잡아 다시 짬)
    const want0 = Math.max(it.start, arrive);
    const rested = avoidRest(want0, it.minutes, opts.rest);
    const want = rested.start;
    const fitted0 = weekday != null ? fitOpening(it.candidate.place.openingHours, weekday, want, rested.minutes) : null;
    // 영업시간에 맞추다 낮잠 시간에 걸리면 영업시간 맞추기를 버림(검증이 잡음)
    const fitted = fitted0 && overlapsRest(fitted0.start, fitted0.minutes, opts.rest) ? null : fitted0;
    const fit = fitted && dayEnd - fitted.start >= 20 ? fitted : null;
    const start = fit?.start ?? want;
    // 끝 시각을 넘기면 머무는 시간을 줄여 보고(최소 20분), 그래도 안 되면 뺌
    const minutes = Math.min(fit?.minutes ?? rested.minutes, dayEnd - start);
    if (minutes < 20 && !it.candidate.mustVisit) {
      dropped++;
      continue;
    }
    const m = Math.max(minutes, 20);
    if (prev) prev.legToNext = leg;
    kept.push({ ...it, start, minutes: m, end: start + m, legToNext: null });
    free = start + m;
  }
  return { items: kept, dropped };
}

/** 낮잠 시간 앞에서 끝내려고 줄일 때 최소로 남길 머무는 시간(분). 이보다 짧아지면 낮잠 뒤로 미룸 */
const MIN_BEFORE_REST_MIN = 30;

export const overlapsRest = (start: number, minutes: number, rest: RestWindow[] = []) => rest.some((r) => start < r.end && start + minutes > r.start);

/**
 * 낮잠 시간에 머물지 않게: 낮잠 중에 시작하면 끝난 뒤로 미루고, 걸쳐 있으면 낮잠 전까지로 줄이거나(30분 이상 남을 때) 뒤로 미룸.
 * 예: 12:00부터 70분(13:10까지) → 12:00~13:00 60분, 13:18 시작 → 15:00 시작
 */
export function avoidRest(start: number, minutes: number, rest: RestWindow[] = []): { start: number; minutes: number } {
  let s = start;
  let m = minutes;
  for (const r of [...rest].sort((a, b) => a.start - b.start)) {
    if (s >= r.start && s < r.end) s = r.end;
    else if (s < r.start && s + m > r.start) {
      if (r.start - s >= MIN_BEFORE_REST_MIN) m = r.start - s;
      else s = r.end;
    }
  }
  return { start: s, minutes: m };
}

/** 오래 머무는 곳의 최소 머무는 시간(분). 구글 primaryType, 카카오 분류 끝 단계 */
const LONG_STAY_GOOGLE: Record<string, number> = { amusement_park: 240, amusement_center: 240, theme_park: 240, water_park: 240, ski_resort: 240, aquarium: 120, zoo: 120, wildlife_park: 120 };
const LONG_STAY_KAKAO: Record<string, number> = { 테마파크: 120, 놀이공원: 180, 워터파크: 180, 아쿠아리움: 120, 동물원: 120 };

/** 놀이공원·수족관처럼 짧게 들를 수 없는 곳이면 최소 머무는 시간(분), 아니면 null */
export function minStayMin(p: Pick<Place, 'provider' | 'categoryDetail'>): number | null {
  const d = p.categoryDetail ?? '';
  if (p.provider === 'google') return LONG_STAY_GOOGLE[d] ?? null;
  return LONG_STAY_KAKAO[d.split('>').pop()!.trim()] ?? null;
}

/** 여는 시각까지 기다릴 수 있는 최대(분). 더 길면 AI 다시 짜기에 맡김 */
export const MAX_OPEN_WAIT_MIN = 60;
/** 닫기 전에 나오려고 줄일 때 최소로 남길 머무는 시간(분) */
const MIN_STAY_MIN = 30;

const hhmmMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(2));

/**
 * 영업시간에 맞춘 시작 시각·머무는 시간. 바꿀 게 없거나 맞출 수 없으면 null(검증이 잡아 다시 짬).
 * - 아직 안 열었고 MAX_OPEN_WAIT_MIN 안에 열면 그 시각으로 미룸(브레이크 타임 뒤 다시 여는 것도)
 * - 열려 있는 동안 들어가는데 닫는 시각을 넘기면, 30분 이상 남을 때만 닫기 전까지로 줄임
 * 쉬는 날·영업시간을 모르는 곳은 건드리지 않음
 */
export function fitOpening(h: OpeningHours | null | undefined, weekday: Weekday, start: number, minutes: number): { start: number; minutes: number } | null {
  if (!h || h.alwaysOpen || !h.periods.length || h.closedDays?.includes(weekday)) return null;
  const spans = h.periods
    .filter((p) => p.day === weekday)
    .map((p) => {
      const o = hhmmMin(p.open);
      let c = hhmmMin(p.close);
      if (c <= o) c += 1440;
      return { o, c };
    })
    .sort((a, b) => a.o - b.o);
  if (!spans.length) return null;
  if (spans.some((x) => x.o <= start && start + minutes <= x.c)) return null; // 이미 맞음
  const inside = spans.find((x) => x.o <= start && start < x.c);
  if (inside) return inside.c - start >= MIN_STAY_MIN ? { start, minutes: inside.c - start } : null;
  const next = spans.find((x) => x.o > start);
  if (!next || next.o - start > MAX_OPEN_WAIT_MIN) return null;
  return { start: next.o, minutes: Math.min(minutes, next.c - next.o) };
}

export const youtubeUrl = (y: Pick<CandidateYoutube, 'videoId' | 'timestampSeconds'>) =>
  `https://youtu.be/${y.videoId}${y.timestampSeconds != null ? `?t=${y.timestampSeconds}` : ''}`;

// ── 수정 (부분만 다시 짜기) ───────────────────────────────

/**
 * 조건이 이만큼 바뀌면 처음부터 다시 짭니다(날짜·시간 틀, 인원, 숙소, 현지 이동이 바뀜).
 * 관심사·꼭 갈 곳·메모·걷기·예산만 바뀌었거나 그대로면 지금 일정을 두고 고칠 날만 다시 짭니다.
 */
const FRAME_FIELDS: Array<keyof TripConditions> = [
  'destination', 'startDate', 'endDate', 'nights', 'outbound', 'inbound', 'intercityMode', 'flight',
  'travelers', 'adults', 'seniors', 'children', 'companion', 'lodging', 'localTransport',
];

export function needsFullReplan(before: TripConditions, after: TripConditions): boolean {
  return FRAME_FIELDS.some((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
}

/** 지금 일정의 장소를 후보로 되돌립니다(수정 때 "그대로 둘 곳"도 번호로 고를 수 있게) */
export function itemToCandidate(it: PlanItem): RawCandidate {
  return {
    place: it.place,
    source: it.youtube ? 'youtube' : 'search',
    mustVisit: it.mustVisit,
    youtube: it.youtube ? { mentions: it.youtube.mentions, videoId: it.youtube.videoId, timestampSeconds: it.youtube.timestampSeconds, note: it.youtube.note, notes: it.youtube.notes, tip: it.youtube.tip, userVideo: it.youtube.userVideo, videos: it.youtube.videos } : null,
    hoursChecked: it.hoursChecked,
  };
}

/** 장소가 나온 영상 목록 합치기: 출처 영상(a.videoId)을 맨 앞에, 같은 영상은 한 번, 최대 YOUTUBE_VIDEOS_MAX개 */
export function mergeVideos(a: CandidateYoutube, b: CandidateYoutube): NonNullable<CandidateYoutube['videos']> {
  const all = [{ videoId: a.videoId, timestampSeconds: a.timestampSeconds }, ...(a.videos ?? []), { videoId: b.videoId, timestampSeconds: b.timestampSeconds }, ...(b.videos ?? [])];
  const seen = new Set<string>();
  return all.filter((v) => !seen.has(v.videoId) && Boolean(seen.add(v.videoId))).slice(0, YOUTUBE_VIDEOS_MAX);
}

export const placeKey = (p: Pick<Place, 'provider' | 'providerPlaceId'>) => `${p.provider}:${p.providerPlaceId}`;

/** 프롬프트에 쓰는 하루 요약. 예: "2일차 1/23(토) 전포·광안리 | 09:30 희와제과 → 10:40 구프" */
export function planDayLine(d: PlanDay, idOf?: (it: PlanItem) => string | undefined, opts: { /** 장소 사이 이동 분을 화살표에 적음(검증 다시 짜기) */ legs?: boolean } = {}): string {
  const md = `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))}(${d.weekday})`;
  if (d.kind === 'travel') return `${d.day}일차 ${md} 이동만`;
  const items = d.items
    .map((it, i) => `${i && opts.legs ? `(${d.items[i - 1].legToNext?.durationMin ?? '?'}분)→ ` : ''}${it.start} ${idOf?.(it) ? `${idOf(it)} ` : ''}${it.place.name}(${it.place.category})`)
    .join(opts.legs ? ' ' : ' → ');
  return `${d.day}일차 ${md} ${d.areas.join('·')} | ${items || '비어 있음'}`;
}

/** 고친 날을 지금 일정에 끼워 넣습니다. 꼭 갈 곳 누락은 전체를 다시 봅니다 */
export function mergeRevisedDays(plan: TripPlan, revised: PlanDay[], mustVisit: string[]): TripPlan {
  const byDay = new Map(revised.map((d) => [d.day, d]));
  const days = plan.days.map((d) => byDay.get(d.day) ?? d);
  const inPlan = (m: string) =>
    days.some((d) => d.items.some((i) => i.mustVisit && sameName(i.mustVisit, m)) || (d.kind !== 'travel' && d.areas.some((a) => sameName(a, m))));
  return { ...plan, days, missingMustVisit: mustVisit.filter((m) => !inPlan(m)) };
}

/** 바뀐 날: 장소 구성이나 시각이 달라진 날 */
export function changedPlanDays(before: TripPlan, after: TripPlan): number[] {
  const key = (d: PlanDay | undefined) => (d ? JSON.stringify(d.items.map((i) => [placeKey(i.place), i.start])) : '');
  return after.days.filter((d) => key(before.days.find((b) => b.day === d.day)) !== key(d)).map((d) => d.day);
}

/**
 * 수정 결과 문장(3.7 검수 1번). AI 답은 코드 검증 전 초안 기준이라, 검증이 초안 장소를 빼거나 그날을 다시 짜면
 * "바꿨어요"가 거짓이 됩니다. 초안에 있었는데 결과에 없는 곳을 코드가 밝히고, 바뀐 날이 없으면 수정이 아니라 답(answer)으로 돌립니다.
 */
type PlacedDay = { items: Array<{ place: Place }> };
export function revisionOutcome(o: { aiReply: string; draft: PlacedDay[]; result: PlacedDay[]; changed: number[] }): { action: 'edit' | 'answer'; reply: string } {
  const kept = new Set(o.result.flatMap((d) => d.items.map((i) => placeKey(i.place))));
  const dropped = [...new Set(o.draft.flatMap((d) => d.items.filter((i) => !kept.has(placeKey(i.place))).map((i) => i.place.name)))];
  const names = dropped.slice(0, 3).join(', ') + (dropped.length > 3 ? ` 외 ${dropped.length - 3}곳` : '');
  const topic = names ? `${names}${hasBatchim(names) ? '은' : '는'}` : '';
  if (!o.changed.length) {
    return {
      action: 'answer',
      reply: topic
        ? `${topic} 이동 시간이나 영업시간 기준에 맞지 않아 넣지 못했어요. 일정은 그대로 두었으니 다른 곳이나 다른 날로 말씀해 주세요.`
        : o.aiReply || '지금 일정이 이미 요청에 맞아서 그대로 두었어요.',
    };
  }
  return { action: 'edit', reply: topic ? `${o.aiReply} 다만 ${topic} 이동 시간이나 영업시간 기준에 맞지 않아 뺐어요.` : o.aiReply };
}

/** 마지막 글자에 받침이 있는지(한글이 아니면 숫자·영문 끝도 받침 없는 것으로 봄) */
function hasBatchim(s: string): boolean {
  const ch = s.trim().replace(/[)\]'"’”.\s]+$/, '').slice(-1);
  const code = ch.charCodeAt(0) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}

/**
 * 화면이 보낸 일정을 믿을 수 있는 모양으로 읽습니다(수정 때). 모양이 틀리면 null.
 * 장소는 카카오·구글 ID와 좌표가 있는 것만 남깁니다(지어낸 장소가 끼어들지 않게).
 */
const ANCHOR_KINDS = new Set(['arrive', 'depart', 'lodging']);
function readAnchor(a: unknown): PlanAnchor | null {
  const x = a as Partial<PlanAnchor> | null;
  return x && ANCHOR_KINDS.has(x.kind as string) && typeof x.name === 'string' && Number.isFinite(x.location?.lat) && Number.isFinite(x.location?.lng)
    ? { kind: x.kind!, name: x.name.slice(0, 60), location: { lat: x.location!.lat, lng: x.location!.lng } }
    : null;
}
function readAnchorLeg(a: unknown): AnchorLeg | null {
  const x = a as Partial<AnchorLeg> | null;
  return x && ANCHOR_KINDS.has(x.kind as string) && typeof x.name === 'string' && x.leg && Number.isFinite(x.leg.durationMin) ? { kind: x.kind!, name: x.name.slice(0, 60), leg: x.leg, tip: typeof x.tip === 'string' ? x.tip.slice(0, 140) : null } : null;
}

function readKeptBudget(b: unknown): TripBudget | null {
  if (!b || typeof b !== 'object' || !Array.isArray((b as TripBudget).lines) || !Number.isFinite((b as TripBudget).totalKrw)) return null;
  const { override: raw, ...rest } = b as TripBudget;
  const override = readBudgetOverride(raw);
  return { ...rest, ...(Object.keys(override).length ? { override } : {}) };
}

export function readPlan(value: unknown): TripPlan | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<TripPlan>;
  if (!Array.isArray(v.days) || !v.days.length || v.days.length > 15) return null;
  const okPlace = (p: Place | undefined): p is Place =>
    !!p && (p.provider === 'kakao' || p.provider === 'google' || p.provider === 'tour_api') && typeof p.providerPlaceId === 'string' && !!p.providerPlaceId
    && typeof p.name === 'string' && Number.isFinite(p.location?.lat) && Number.isFinite(p.location?.lng);
  const days: PlanDay[] = [];
  for (const d of v.days) {
    if (!d || typeof d.day !== 'number' || typeof d.date !== 'string' || !Array.isArray(d.items)) return null;
    const items = d.items.filter((it) => it && okPlace(it.place) && isTime(it.start) && isTime(it.end)).slice(0, 12).map((it) => ({
      ...it,
      why: typeof it.why === 'string' ? it.why.slice(0, 80) : '',
      does: typeof it.does === 'string' && it.does ? it.does.slice(0, 60) : undefined,
      tip: typeof it.tip === 'string' && it.tip ? it.tip.slice(0, 80) : undefined,
      hours: it.hours === 'open' || it.hours === 'closed' ? it.hours : 'unknown',
      hoursChecked: Boolean(it.hoursChecked),
      mustVisit: typeof it.mustVisit === 'string' ? it.mustVisit.slice(0, 40) : null,
    })) as PlanItem[];
    days.push({
      ...d,
      areas: Array.isArray(d.areas) ? d.areas.filter((a) => typeof a === 'string').slice(0, 3) : [],
      theme: typeof d.theme === 'string' ? d.theme.slice(0, 60) : '',
      point: typeof d.point === 'string' && d.point ? d.point.slice(0, 200) : undefined,
      items,
      fromAnchor: readAnchorLeg(d.fromAnchor),
      toAnchor: readAnchorLeg(d.toAnchor),
    });
  }
  return {
    days,
    lodging: v.lodging ?? null,
    anchors: v.anchors && typeof v.anchors === 'object' ? { arrive: readAnchor(v.anchors.arrive), depart: readAnchor(v.anchors.depart), lodging: readAnchor(v.anchors.lodging) } : undefined,
    missingMustVisit: Array.isArray(v.missingMustVisit) ? v.missingMustVisit.filter((m) => typeof m === 'string').slice(0, 10) : [],
    stats: v.stats as PlanStats,
    // 검증·예산은 서버가 수정 뒤 다시 계산하므로 모양만 맞춤.
    // 예산은 화면이 보낸 걸 그대로 두되(숫자는 믿지 않고 다시 셈), 예산 탭에서 넣은 실제 가격(override)만 걸러서 이어 감(4.4)
    checks: { found: 0, rewritten: [], removed: [], trimmed: [], rejected: null, issues: [] },
    budget: readKeptBudget(v.budget),
  };
}

// ── 화면 글자 ─────────────────────────────────────────────

const MODE_WORD: Record<RouteLeg['mode'], string> = { walk: '도보', transit: '대중교통', drive: '차량' };

/** 예: "지하철 2호선 · 18분", "도보 6분", "대중교통 약 25분" */
export function legLabel(l: PlanLeg): string {
  const time = `${l.source === 'estimate' ? '약 ' : ''}${l.durationMin}분`;
  if (l.mode === 'walk') return `도보 ${time}`;
  return `${l.line ?? MODE_WORD[l.mode]} · ${time}`;
}

const WEEKDAY_FULL = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

/**
 * 영업시간 글을 일정 카드와 같은 24시간제로. 구글 "금요일: 오전 11:00~오후 9:00" → "금요일 11:00–21:00",
 * TourAPI "10:00~18:00" → "10:00–18:00"
 */
function clockText(line: string): string {
  return line
    .replace(/^([월화수목금토일]요일):\s*/, '$1 ')
    .replace(/(오전|오후)\s*(\d{1,2}):(\d{2})/g, (_, ap: string, h: string, m: string) => {
      const hour = (Number(h) % 12) + (ap === '오후' ? 12 : 0);
      return `${String(hour).padStart(2, '0')}:${m}`;
    })
    .replace(/(\d{1,2}:\d{2})\s*[~∼-]\s*(?=\d{1,2}:\d{2})/g, '$1–');
}

/**
 * 영업시간 원문 한 줄(있을 때만). 시간표로 못 읽은 TourAPI 글도 사람에게는 쓸모 있어 카드에 그대로 보여 줍니다.
 * - 구글: 요일별 설명 7줄 중 그날 요일 줄(예: "금요일 11:00–21:00", 원문 "금요일: 오전 11:00~오후 9:00")
 * - TourAPI: 이용시간·쉬는 날 글을 한 줄로 이어 maxLength에서 자름
 */
export function hoursText(h: OpeningHours | null | undefined, weekday?: number, maxLength = 90): string | null {
  if (!h) return null;
  if (h.alwaysOpen) return '24시간';
  const lines = (h.text ?? []).map((t) => clockText(t.replace(/\s+/g, ' ').trim())).filter(Boolean);
  if (!lines.length) return null;
  const dayLine = weekday != null ? lines.find((l) => l.startsWith(WEEKDAY_FULL[weekday])) : undefined;
  const text = dayLine ?? lines.join(' · ');
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

/** 부분 수정 범위: 다시 짤 날(그날 지역·성격)과 새 장소 검색어. 여러 날 수정 확인 뒤 화면이 그대로 돌려보냄 */
export type ReviseScope = { days: Array<{ day: number; areas: string[]; theme: string }>; searches: string[] };

/** 화면이 돌려보낸 수정 범위를 읽음. 모양이 틀리면 null */
export function readReviseScope(value: unknown): ReviseScope | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.days)) return null;
  const strs = (a: unknown, max: number, len: number) =>
    (Array.isArray(a) ? a : []).filter((s): s is string => typeof s === 'string' && Boolean(s.trim())).map((s) => s.trim().slice(0, len)).slice(0, max);
  const days = v.days
    .filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === 'object' && Number.isInteger((d as { day?: unknown }).day))
    .map((d) => ({ day: d.day as number, areas: strs(d.areas, 3, 40), theme: typeof d.theme === 'string' ? d.theme.trim().slice(0, 60) : '' }));
  if (!days.length) return null;
  return { days, searches: strs(v.searches, 2, 40) };
}
