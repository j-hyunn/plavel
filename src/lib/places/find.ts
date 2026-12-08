import { kakaoGroupFor } from './category';
import type { CityInfo } from './cities';
import { distanceM } from './geo';
import { branchArea, pickBest, stripBranch, type MatchCandidate } from './match';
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
  | { ok: false; reason: string; bestScore: number; bestName?: string; calls: number };

const hasHangul = (s: string | null | undefined) => !!s && /[가-힣]/.test(s);

function toCandidates(places: Place[]): Array<MatchCandidate<Place>> {
  return places.map((p, rank) => ({ item: p, name: p.name, category: p.category, rank }));
}

export async function findDomesticPlace(vp: VideoPlaceInput, city: CityInfo | undefined, search: Searchers): Promise<FindResult> {
  const names = [vp.nameKo, hasHangul(vp.nameLocal) ? vp.nameLocal : null];
  const inCity = (p: Place) => !city?.addressToken || (p.address ?? '').includes(city.addressToken);
  let calls = 0;
  let best: FindResult | null = null;

  const queries = city ? [`${city.city} ${vp.nameKo}`, vp.nameKo] : [vp.nameKo];
  for (const q of queries) {
    calls++;
    const found = (await search.kakao(q, {})).filter(inCity);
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
  const reason = found.length && !near.length ? `${city?.city ?? ''} 밖의 결과만 있음`.trim() : pick.reason;
  return { ok: false, reason, bestScore: pick.bestScore, bestName: pick.bestName, calls: 1 };
}

/** 카카오가 못 찾은 국내 장소를 구글로 한 번 더(구글은 철자가 조금 틀려도 찾아 줄 때가 있음). 구글 검색 1회 */
export async function findDomesticByGoogle(vp: VideoPlaceInput, city: CityInfo | undefined, search: Searchers): Promise<FindResult> {
  if (!city) return { ok: false, reason: '도시 정보 없음', bestScore: 0, calls: 0 };
  const names = [vp.nameKo, vp.nameLocal];
  const found = await search.google(`${vp.nameKo} ${city.city}`, { near: city.center, radiusM: Math.min(50_000, city.radiusKm * 1000) });
  const near = found.filter((p) => distanceM(p.location, city.center) <= city.radiusKm * 1000);
  const pick = pickBest(names, vp.category, toCandidates(near));
  if (pick.ok) return { ok: true, place: pick.item, score: pick.score, calls: 1 };
  const reason = found.length && !near.length ? `${city.city} 밖의 결과만 있음(구글)` : `${pick.reason}(구글)`;
  return { ok: false, reason, bestScore: pick.bestScore, bestName: pick.bestName, calls: 1 };
}
