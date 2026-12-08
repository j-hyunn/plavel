import { kakaoGroupFor } from './category';
import type { CityInfo } from './cities';
import { distanceM } from './geo';
import { bestNameScore, branchArea, editDistance, genericNameReason, normalizeName, pickBest, stripBranch, type MatchCandidate } from './match';
import type { Place, PlaceCategory } from './types';

/**
 * 영상에서 뽑은 장소 이름 하나 → 실제 장소(카카오·구글) 찾기 (WBS 2.6)
 * 검색 함수는 밖에서 넘겨받아(테스트에선 가짜) 네트워크 없이도 규칙을 확인할 수 있습니다.
 *
 * 규칙
 * - 국내(카카오): "도시 이름" 검색 → 주소에 도시가 들어간 결과만 → 이름 점수로 고름. 못 찾으면 이름만으로 한 번 더.
 *   "88버거 서귀포본점"처럼 지점 표시 때문에 검색이 안 되면 지점을 떼고 찾되, 이름이나 주소에 그 지역("서귀포")이 있는 곳만 받음.
 * - 국내인데 카카오가 못 찾으면(새 가게·이름 오타 등) 구글로 한 번 더: "한국어 이름 + 도시" → 도시 반경 안만 → 같은 이름 점수 기준.
 * - 해외(구글): "현지 이름 + 영어 도시 이름"을 도시 근처 우선으로 검색 → 도시 반경 안 결과만 → 이름 점수로 고름.
 * - 이름 점수는 match.ts(같으면 1, 포함 0.85+, 나머지 글자 겹침). 분류가 맞으면 조금 더 줌.
 */
export type VideoPlaceInput = {
  nameKo: string;
  nameLocal?: string | null;
  category?: PlaceCategory | null;
};

export type Searchers = {
  kakao: (query: string, opts: { categoryGroupCode?: string }) => Promise<Place[]>;
  google: (query: string, opts: { near?: { lat: number; lng: number }; radiusM?: number }) => Promise<Place[]>;
};

export type FindResult =
  | { ok: true; place: Place; score: number; calls: number }
  | { ok: false; reason: string; bestScore: number; bestName?: string; calls: number; elsewhere?: string };

/**
 * 도시 밖 결과 중 이름이 똑같은 곳(표기 차이만 맞춘 뒤) → "서울 강서구 김포국제공항" 같은 설명. 없으면 undefined.
 * 이런 곳은 출발 공항·경유역처럼 이 도시 장소가 아니라서 연결 대상에서 뺍니다. 이름 일부만 같은 곳("우운" ↔ "우운치")은 해당 안 됨.
 */
function elsewhereOf(names: Array<string | null | undefined>, outside: Place[], category?: PlaceCategory | null): string | undefined {
  const qs = names.filter((n): n is string => !!n).map(normalizeName);
  // 똑같거나, 교통(공항·역)이면 결과 이름이 영상 속 이름으로 시작해도 됨: "김포공항" ↔ "김포국제공항 국내선"
  // (가게는 "돌담에" ↔ "돌담에속삭이는햇살"처럼 다른 곳일 때가 많아 똑같을 때만)
  const same = (o: Place) => {
    const n = normalizeName(o.name);
    return qs.some((q) => q === n || (category === '교통' && [...q].length >= 3 && n.startsWith(q)));
  };
  const p = outside.find(same);
  if (!p) return undefined;
  const addr = (p.address ?? '').replace(/^대한민국\s*/, '');
  const area = /^[가-힣]/.test(addr) ? addr.split(/\s+/).slice(0, 2).join(' ') : '';
  return `${area} ${p.name}`.trim();
}

const hasHangul = (s: string | null | undefined) => !!s && /[가-힣]/.test(s);

function toCandidates(places: Place[]): Array<MatchCandidate<Place>> {
  return places.map((p, rank) => ({ item: p, name: p.name, category: p.category, rank }));
}

/**
 * 찾기 전에 이름 확인: 일반 명칭("숙소", "브런치 카페")이면 찾지 않고 제외 이유를 돌려줍니다.
 * 한국어 이름은 일반 명칭인데 현지 이름이 실제 이름이면("숙소" / "스테이인터뷰 제주") 현지 이름으로 찾습니다.
 */
export function prepareInput(vp: VideoPlaceInput, city: CityInfo | undefined): { skip: string } | { input: VideoPlaceInput } {
  const words = city ? [city.city, city.addressToken, city.nameEn.toLowerCase()].filter((w): w is string => !!w) : [];
  const ko = genericNameReason(vp.nameKo, words);
  if (!ko) return { input: vp };
  const local = vp.nameLocal?.trim();
  if (local && !genericNameReason(local, words) && (hasHangul(local) || !city?.isDomestic)) {
    return { input: { ...vp, nameKo: local, nameLocal: null } };
  }
  return { skip: ko };
}

export async function findDomesticPlace(vp: VideoPlaceInput, city: CityInfo | undefined, search: Searchers): Promise<FindResult> {
  const names = [vp.nameKo, hasHangul(vp.nameLocal) ? vp.nameLocal : null];
  const inCity = (p: Place) => !city?.addressToken || (p.address ?? '').includes(city.addressToken);
  let calls = 0;
  let best: FindResult | null = null;

  const queries = city ? [`${city.city} ${vp.nameKo}`, vp.nameKo] : [vp.nameKo];
  const outside: Place[] = [];
  for (const q of queries) {
    calls++;
    const all = await search.kakao(q, {});
    outside.push(...all.filter((p) => !inCity(p)));
    const found = all.filter(inCity);
    const pick = pickBest(names, vp.category, toCandidates(found));
    if (pick.ok) return { ok: true, place: pick.item, score: pick.score, calls };
    if (!best || pick.bestScore > (best.ok ? 1 : best.bestScore)) {
      best = { ok: false, reason: found.length ? pick.reason : `${city?.city ?? ''} 안에서 검색 결과 없음`.trim(), bestScore: pick.bestScore, bestName: pick.bestName, calls };
    }
  }
  // 식당·카페는 분류를 좁혀 한 번 더(체인점 이름이 흔한 경우)
  const group = kakaoGroupFor(vp.category);
  if (group && city) {
    calls++;
    const found = (await search.kakao(`${city.city} ${vp.nameKo}`, { categoryGroupCode: group })).filter(inCity);
    const pick = pickBest(names, vp.category, toCandidates(found));
    if (pick.ok) return { ok: true, place: pick.item, score: pick.score, calls };
  }
  // 지점 떼고 한 번 더(다른 지점에 붙지 않게 지역 이름이 맞는 곳만)
  const area = branchArea(vp.nameKo);
  const base = stripBranch(vp.nameKo);
  if (area && base && base !== vp.nameKo) {
    calls++;
    const found = (await search.kakao(base, {}))
      .filter(inCity)
      .filter((p) => p.name.includes(area) || (p.address ?? '').includes(area));
    const pick = pickBest([base], vp.category, toCandidates(found));
    if (pick.ok) return { ok: true, place: pick.item, score: pick.score, calls };
  }
  const elsewhere = city ? elsewhereOf(names, outside, vp.category) : undefined;
  if (elsewhere) return { ...(best as Extract<FindResult, { ok: false }>), reason: `다른 지역 장소(${elsewhere})`, elsewhere, calls };
  return { ...(best as Extract<FindResult, { ok: false }>), calls };
}

export async function findOverseasPlace(vp: VideoPlaceInput, city: CityInfo | undefined, search: Searchers): Promise<FindResult> {
  const names = [vp.nameKo, vp.nameLocal];
  const base = vp.nameLocal && vp.nameLocal.trim() ? vp.nameLocal : vp.nameKo;
  const query = city ? `${base} ${city.nameEn}` : base;
  const found = await search.google(query, city ? { near: city.center, radiusM: Math.min(50_000, city.radiusKm * 1000) } : {});
  const inCity = (p: Place) => !city || distanceM(p.location, city.center) <= city.radiusKm * 1000;
  const near = found.filter(inCity);
  const pick = pickBest(names, vp.category, toCandidates(near));
  if (pick.ok) return { ok: true, place: pick.item, score: pick.score, calls: 1 };
  const elsewhere = city && !near.length ? elsewhereOf(names, found, vp.category) : undefined;
  if (elsewhere) return { ok: false, reason: `다른 지역 장소(${elsewhere})`, elsewhere, bestScore: pick.bestScore, bestName: pick.bestName, calls: 1 };
  const reason = found.length && !near.length ? `${city?.city ?? ''} 밖의 결과만 있음`.trim() : pick.reason;
  return { ok: false, reason, bestScore: pick.bestScore, bestName: pick.bestName, calls: 1 };
}

/** 국내 구글 대체 검색에서 받는 최소 이름 점수(오타 한 글자 "성아시돌목장" ↔ "성이시돌목장"이 0.6) */
const GOOGLE_DOMESTIC_MIN = 0.6;

/** 카카오가 못 찾은 국내 장소를 구글로 한 번 더(구글은 철자가 조금 틀려도 찾아 줄 때가 있음). 구글 검색 1회 */
export async function findDomesticByGoogle(vp: VideoPlaceInput, city: CityInfo | undefined, search: Searchers): Promise<FindResult> {
  if (!city) return { ok: false, reason: '도시 정보 없음', bestScore: 0, calls: 0 };
  const names = [vp.nameKo, vp.nameLocal];
  const found = await search.google(`${vp.nameKo} ${city.city}`, { near: city.center, radiusM: Math.min(50_000, city.radiusKm * 1000) });
  const near = found.filter((p) => distanceM(p.location, city.center) <= city.radiusKm * 1000);
  // 구글은 비슷한 이름을 넓게 돌려줘서 더 엄격하게 거름(2026-12-08 제주·부산 108곳 시험에서 틀린 연결이 나온 경우들)
  const area = branchArea(vp.nameKo);
  const qs = names.filter((n): n is string => !!n).map(normalizeName);
  const safe = near.filter((p) => {
    const n = normalizeName(p.name);
    // 이름 일부만 같은 짧은 이름("광명역" → "광명", "애온기" → "온기")은 다른 곳일 때가 많음
    if (!qs.includes(n) && qs.some((q) => q.length > n.length && q.includes(n))) return false;
    // "애월점"처럼 지점을 말했으면 그 지역 지점만
    if (area && !p.name.includes(area) && !(p.address ?? '').includes(area)) return false;
    // 한쪽이 다른 쪽을 품지 않으면 오타 한 글자까지만("성아시돌목장" ↔ "성이시돌목장"은 받고, "김녕해수욕장 해안 산책로" ↔ "함덕해수욕장 해안산책로"는 막음)
    const cands = [n, normalizeName(stripBranch(p.name))];
    const qAll = [...qs, ...names.filter((x): x is string => !!x).map((x) => normalizeName(stripBranch(x)))];
    const contains = qAll.some((q) => cands.some((c) => q && c && (q.includes(c) || c.includes(q))));
    if (!contains && !qAll.some((q) => cands.some((c) => editDistance(q, c) <= 1))) return false;
    // 첫 결과 봐주기 없이 이름이 어느 정도 같아야 함("포항경주공항" → "제주국제공항" 같은 경우 막음)
    return bestNameScore(names, p.name) >= GOOGLE_DOMESTIC_MIN;
  });
  const pick = pickBest(names, vp.category, toCandidates(safe));
  if (pick.ok) return { ok: true, place: pick.item, score: pick.score, calls: 1 };
  const elsewhere = !near.length ? elsewhereOf(names, found, vp.category) : undefined;
  if (elsewhere) return { ok: false, reason: `다른 지역 장소(${elsewhere}, 구글)`, elsewhere, bestScore: pick.bestScore, bestName: pick.bestName, calls: 1 };
  const reason = found.length && !near.length ? `${city.city} 밖의 결과만 있음(구글)` : `${near.length && !safe.length ? '이름이 충분히 같지 않음' : pick.reason}(구글)`;
  return { ok: false, reason, bestScore: pick.bestScore, bestName: pick.bestName, calls: 1 };
}

/** 같은 장소로 보는 거리(카카오·구글 좌표는 입구·건물 중심 차이로 수십 m 어긋남) */
export const SAME_PLACE_M = 200;

/**
 * 구글로 찾은 국내 장소가 이미 저장된 카카오 장소와 같은 곳인지(근처 + 이름이 같거나 오타 한 글자).
 * 같으면 그 카카오 장소 id를 돌려줘 같은 곳이 두 줄로 저장되지 않게 합니다("성 이시돌 목장"(구글) = "성이시돌목장"(카카오)).
 */
export function sameStoredPlace(
  found: Pick<Place, 'name' | 'location'>,
  names: Array<string | null | undefined>,
  stored: Array<{ id: string; name: string; lat: number | null; lng: number | null }>,
): string | null {
  const qs = [found.name, ...names].filter((n): n is string => !!n);
  let best: { id: string; d: number } | null = null;
  for (const p of stored) {
    if (p.lat == null || p.lng == null) continue;
    const d = distanceM(found.location, { lat: p.lat, lng: p.lng });
    if (d > SAME_PLACE_M) continue;
    const n = normalizeName(p.name);
    const nameOk = bestNameScore(qs, p.name) >= 0.9 || qs.some((q) => editDistance(normalizeName(q), n) <= 1);
    if (nameOk && (!best || d < best.d)) best = { id: p.id, d };
  }
  return best?.id ?? null;
}
