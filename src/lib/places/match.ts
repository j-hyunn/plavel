import type { PlaceCategory } from './types';

/**
 * 이름 비교와 후보 고르기. 영상에서 뽑은 이름("오설록 티 뮤지엄")과
 * 카카오·구글 이름("오설록티뮤지엄")이 같은 곳인지 점수(0~1)로 봅니다. 네트워크를 쓰지 않아 테스트하기 쉽습니다.
 */

/** 이름을 비교하기 좋게: 전각→반각, 소문자, 공백·기호 제거, 흔한 표기 차이 맞추기 */
export function normalizeName(s: string) {
  let t = s.normalize('NFKC').toLowerCase();
  t = t.replace(/\(.*?\)|\[.*?\]/g, ' ');
  t = t.replace(/[\s·・.,'’"“”\-_/&!?~:|]+/g, '');
  for (const [a, b] of SYNONYMS) t = t.replaceAll(a, b);
  return t;
}

const SYNONYMS: Array<[string, string]> = [
  ['해수욕장', '해변'],
  ['국제공항', '공항'],
  ['박물관', '뮤지엄'],
  ['museum', '뮤지엄'],
  ['coffee', '커피'],
  ['cafe', '카페'],
  ['café', '카페'],
  ['렌터카', '렌트카'],
  // "종달리초등학교"(마을 이름+리) ↔ 카카오 "종달초등학교"
  ['리초등학교', '초등학교'],
];

/** 지점 표시("중문점", "본점", "Jungmun Branch")를 뗀 이름 */
export function stripBranch(s: string) {
  return s
    .replace(/\s+[^\s]+(점|지점|본점|직영점)$/u, '')
    .replace(/\s+(본점|직영점)$/u, '')
    .replace(/\s+[^\s]+\s+branch$/iu, '')
    .trim();
}

/** 지점 표시에서 지역 이름만("서귀포본점" → "서귀포", "애월점" → "애월"). 지점 표시가 없으면 null */
export function branchArea(s: string) {
  const m = s.trim().match(/\s+([^\s]+?)(본점|직영점|지점|점)$/u);
  return m && [...m[1]].length >= 2 ? m[1] : null;
}

function bigrams(s: string) {
  const out: string[] = [];
  const chars = [...s];
  if (chars.length < 2) return chars;
  for (let i = 0; i < chars.length - 1; i++) out.push(chars[i] + chars[i + 1]);
  return out;
}

/** 두 이름의 비슷한 정도(0~1). 같으면 1, 한쪽이 다른 쪽을 포함하면 0.85 이상, 나머지는 두 글자 묶음 겹침 */
export function nameSimilarity(a: string, b: string) {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if ([...short].length >= 2 && long.includes(short)) {
    // 짧은 쪽이 긴 쪽의 대부분일수록 높게(최소 0.85)
    return 0.85 + 0.1 * ([...short].length / [...long].length);
  }
  const A = bigrams(x);
  const B = bigrams(y);
  const pool = new Map<string, number>();
  for (const g of B) pool.set(g, (pool.get(g) ?? 0) + 1);
  let hit = 0;
  for (const g of A) {
    const n = pool.get(g) ?? 0;
    if (n > 0) {
      hit++;
      pool.set(g, n - 1);
    }
  }
  return (2 * hit) / (A.length + B.length);
}

/** 여러 이름 표기(한국어·현지어·지점 뗀 것) 중 가장 높은 점수 */
export function bestNameScore(queries: Array<string | null | undefined>, candidate: string) {
  let best = 0;
  for (const q of queries) {
    if (!q) continue;
    best = Math.max(best, nameSimilarity(q, candidate), nameSimilarity(stripBranch(q), stripBranch(candidate)) * 0.95);
  }
  return best;
}

const FOOD: PlaceCategory[] = ['식당', '카페'];
const SIGHT: PlaceCategory[] = ['관광지', '쇼핑'];

/** 분류가 맞으면 +, 크게 어긋나면 - (점수 보정용) */
export function categoryAdjust(expected: PlaceCategory | null | undefined, actual: PlaceCategory) {
  if (!expected || expected === '기타' || actual === '기타') return 0;
  if (expected === actual) return 0.1;
  if (FOOD.includes(expected) && FOOD.includes(actual)) return 0;
  if (SIGHT.includes(expected) && SIGHT.includes(actual)) return 0;
  return -0.1;
}

export type MatchCandidate<T> = { item: T; name: string; category: PlaceCategory; rank: number };

export type MatchDecision<T> =
  | { ok: true; item: T; score: number }
  | { ok: false; reason: string; bestScore: number; bestName?: string };

/** 이 점수 이상이면 바로 연결 */
export const MATCH_ACCEPT = 0.75;
/** 검색 첫 번째 결과이고 분류도 맞으면 이 점수까지 받아 줌 */
export const MATCH_ACCEPT_TOP = 0.5;

/**
 * 후보(이미 도시 범위로 거른 검색 결과) 중 하나를 고릅니다.
 * 점수 = 이름 비슷함 + 분류 보정. 동점이면 검색 순위가 앞선 것.
 */
export function pickBest<T>(
  names: Array<string | null | undefined>,
  expected: PlaceCategory | null | undefined,
  candidates: Array<MatchCandidate<T>>,
): MatchDecision<T> {
  if (!candidates.length) return { ok: false, reason: '검색 결과 없음', bestScore: 0 };
  const scored = candidates
    .map((c) => {
      const nameScore = bestNameScore(names, c.name);
      const adj = categoryAdjust(expected, c.category);
      return { c, nameScore, score: nameScore + adj, adj };
    })
    .sort((a, b) => b.score - a.score || a.c.rank - b.c.rank);
  const top = scored[0];
  if (top.nameScore >= MATCH_ACCEPT && top.adj >= 0) return { ok: true, item: top.c.item, score: round(top.score) };
  if (top.nameScore >= 0.9) return { ok: true, item: top.c.item, score: round(top.score) };
  if (top.c.rank === 0 && top.nameScore >= MATCH_ACCEPT_TOP && top.adj > 0) {
    return { ok: true, item: top.c.item, score: round(top.score) };
  }
  return { ok: false, reason: '이름이 충분히 같지 않음', bestScore: round(top.nameScore), bestName: top.c.name };
}

function round(n: number) {
  return Math.round(Math.min(1, n) * 100) / 100;
}

/** 두 이름(normalizeName 한 것)의 글자 편집 거리 */
export function editDistance(a: string, b: string) {
  const x = [...a];
  const y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[y.length];
}

/**
 * 가게 이름이 아니라 일반 명칭이라 연결할 수 없는 이름("숙소", "애월 숙소", "브런치 카페", "서귀포 바다", 지점 없는 "씨유(CU) 제주").
 * 이런 이름은 검색하면 아무 가게에나 붙어서(예: "카페" → 다른 베이커리카페) 찾지 않고 제외합니다.
 */
const GENERIC_ALONE = new Set(['숙소', '숙박', '호텔', '펜션', '리조트', '게스트하우스', '카페', '브런치', '브런치카페', '베이커리', '식당', '맛집', '음식점', '바다', '해변', '편의점', '마트', '시장', '공항', '역', '터미널', '렌터카', '렌트카', '산책로', 'accommodation', 'hotel', 'cafe', 'restaurant', 'beach', 'sea']);
/** 앞에 지역 이름이 붙어도 일반 명칭인 말("애월 숙소", "서귀포 바다"). "해운대 해수욕장"처럼 실제 장소가 되는 말은 넣지 않음 */
const GENERIC_AFTER_AREA = new Set(['숙소', '숙박', '바다', '맛집', '동네', 'accommodation', 'sea']);
/** 지점 없이 이름만 나오면 어느 가게인지 모르는 체인 */
const CHAINS = new Set(['씨유', 'cu', 'gs25', '세븐일레븐', '이마트24', '스타벅스', '투썸플레이스', '이디야', '메가커피', '컴포즈커피', '빽다방', '올리브영', '다이소', '맥도날드', '버거킹', '롯데리아', '맘스터치', '파리바게뜨', '뚜레쥬르', '배스킨라빈스', '던킨']);

/** 도시 이름이 붙으면 실제 장소가 되는 말("제주 공항", "부산 역") */
const PLACE_WITH_CITY = new Set(['공항', '역', '터미널', '시장', '해변', '산책로']);

export function genericNameReason(name: string, cityWords: string[] = []): string | null {
  const all = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .split(/[\s·,]+/)
    .filter(Boolean);
  const tokens = all.filter((t) => !cityWords.includes(t));
  if (!tokens.length) return '일반 명칭';
  const isGeneric = (t: string) => GENERIC_ALONE.has(normalizeName(t)) || GENERIC_ALONE.has(t);
  const hadCity = tokens.length < all.length;
  const joined = normalizeName(tokens.join(''));
  if (hadCity && PLACE_WITH_CITY.has(joined)) return null;
  if (tokens.every(isGeneric)) return '일반 명칭';
  if (GENERIC_ALONE.has(joined)) return '일반 명칭';
  const last = tokens[tokens.length - 1];
  if (tokens.length === 2 && GENERIC_AFTER_AREA.has(last) && [...tokens[0]].length <= 4) return '일반 명칭';
  if (CHAINS.has(joined)) return '지점 없는 체인 이름';
  return null;
}
