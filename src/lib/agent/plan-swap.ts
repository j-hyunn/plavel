import 'server-only';
import { distanceM } from '@/lib/places/geo';
import type { PlaceCategory, RouteLeg, RouteStep, Weekday } from '@/lib/places/types';
import { estimateBudget } from './budget';
import { collectSwapCandidates, type SwapKind } from './candidates';
import { restWindows, type TripConditions } from './conditions';
import { chainKey, itemText, itemToCandidate, menuKey, minStayMin, NIGHT_FROM, nightOnly, placeKey, roughLeg, toMin, type DraftItem, type PlanCandidate, type PlanDay, type PlanLeg, type TripPlan } from './plan';
import { anchorCandidate, budgetRates, finishDays, legCacheKey, type LegCache } from './plan-ai';
import { fillWhy, openFor } from './plan-check';
import { dayFrames, type SkeletonDay } from './skeleton';
import { swapBlocked, type SwapOption } from './swap';
import { issueScore, travelLimits, validatePlan, type PlanIssue } from './validate';

/**
 * "다른 곳으로 바꾸기" (WBS 4.8, PRD: 수정 게이지를 쓰지 않음). AI를 부르지 않고 코드로만 바꿉니다.
 * 1. 그 자리 근처(3km) 같은 종류 후보: 유튜브 DB + 카카오·구글 검색 1회(collectSwapCandidates)
 * 2. 대략값으로 거름(rankSwaps): 일정에 이미 있는 곳·같은 체인·여행에 이미 나온 메뉴·그 시각에 닫는 곳·낮의 밤 장소·
 *    그 자리에 못 머무는 곳(놀이공원 등)·앞뒤 장소와 먼 곳은 빼고, 영상·평점(리뷰 수)·가까움 순. 서로 150m 안이면 하나만
 * 3. 앞 SWAP_TRIES곳을 실제 이동 구간으로 그날 시간표를 다시 맞추고(finishDays, 바뀌지 않은 구간은 지금 일정 값을 그대로) 검증(validate.ts)
 * 4. 그날 문제가 늘지 않고 새 곳에 걸린 문제가 없는 곳만 최대 SWAP_OPTIONS곳 돌려줌(완료 기준: 바꾼 뒤 검증 다시 통과)
 * 고른 곳은 화면이 applySwap으로 일정에 넣습니다(다른 날·날씨·예약 링크는 그대로).
 */

/** 돌려주는 최대 곳 수 */
export const SWAP_OPTIONS = 3;
/** 실제 구간으로 확인해 보는 곳 수(경로 API 원가: 곳마다 앞뒤 2구간) */
const SWAP_TRIES = 4;
/** 앞뒤 장소에서 대략 이동 최대(분). 동선이 크게 바뀌지 않게 */
const SWAP_LEG_MAX = 30;
/** 고르는 곳끼리 이만큼은 떨어져 있어야 함(m). 같은 곳을 이름만 달리 보이지 않게 */
const SWAP_APART_M = 150;

export class SwapInputError extends Error {}

export function swapKindOf(category: PlaceCategory): SwapKind | null {
  if (category === '식당') return 'food';
  if (category === '카페') return 'cafe';
  return category === '관광지' || category === '쇼핑' || category === '기타' ? 'sight' : null;
}

/** 화면에 있던 이동 구간을 경로 모양으로 되돌림(바뀌지 않은 구간은 경로 API를 다시 부르지 않게) */
export function planLegToRoute(l: PlanLeg): RouteLeg {
  const seconds = l.durationMin * 60;
  const mode: RouteStep['mode'] = l.mode === 'walk' ? 'walk' : l.mode === 'drive' ? 'car' : 'bus';
  return {
    mode: l.mode,
    durationSec: seconds,
    distanceM: l.distanceM,
    fare: l.fare ?? null,
    steps: l.line || l.mode !== 'transit' ? [{ mode, line: l.line, durationSec: seconds, distanceM: l.distanceM }] : [],
    source: l.source,
    mapUrl: l.mapUrl,
    path: l.path ?? null,
    apiCalls: 0,
  };
}

/** 후보 번호(일정 전체에서 겹치지 않게 장소 ID로) */
const swapId = (c: Pick<PlanCandidate, 'place'>) => `s-${placeKey(c.place)}`.replace(/[^\w-]/g, '_');

/**
 * 대략값으로 거른 바꿀 곳(좋은 순). at: 그날 바꿀 칸의 순번
 */
export function rankSwaps(pool: PlanCandidate[], o: { plan: TripPlan; day: PlanDay; at: number; c: Pick<TripConditions, 'children' | 'seniors' | 'walking' | 'companion' | 'localTransport'> }): PlanCandidate[] {
  const cur = o.day.items[o.at];
  const kind = swapKindOf(cur.place.category);
  if (!kind) return [];
  const prev = o.day.items[o.at - 1];
  const next = o.day.items[o.at + 1];
  const others = o.plan.days.flatMap((d) => d.items).filter((i) => i !== cur);
  const used = new Set(o.plan.days.flatMap((d) => d.items.map((i) => placeKey(i.place))));
  const chains = new Set(others.map((i) => chainKey(i.place.name)).filter(Boolean));
  const menus = new Set(others.map((i) => menuKey(i.place)).filter(Boolean));
  const byCar = o.c.localTransport === 'rental_car' || o.c.localTransport === 'taxi';
  const legMax = Math.min(SWAP_LEG_MAX, travelLimits(o.c).legMin);
  const start = toMin(cur.start);
  const weekday = new Date(`${o.day.date}T00:00:00Z`).getUTCDay() as Weekday;
  const rough = (a: PlanCandidate['place']['location'], b: PlanCandidate['place']['location']) => Math.ceil(roughLeg(a, b, byCar).durationSec / 60);
  const scored: Array<{ cand: PlanCandidate; score: number }> = [];
  for (const cand of pool) {
    const p = cand.place;
    if (swapKindOf(p.category) !== kind || used.has(placeKey(p)) || cand.mustVisit) continue;
    const chain = chainKey(p.name);
    if (chain && chains.has(chain)) continue;
    const menu = menuKey(p);
    if (menu && menus.has(menu)) continue;
    if (nightOnly(p) && start < NIGHT_FROM) continue;
    const need = minStayMin(p);
    if (need != null && need > cur.minutes) continue;
    if (p.openingHours && !openFor(p.openingHours, weekday, start, cur.minutes)) continue;
    const a = prev ? rough(prev.place.location, p.location) : 0;
    const b = next ? rough(p.location, next.place.location) : 0;
    if (a > legMax || b > legMax) continue;
    // 영상에 많이 나온 곳·평점 높고 리뷰 많은 곳(리뷰 몇 개뿐인 4.9보다 리뷰 수천 개 4.4)·앞뒤가 가까운 곳 먼저
    scored.push({ cand, score: (cand.youtube?.mentions ?? 0) * 10 + (p.rating ?? 4) * 5 + Math.log10((p.ratingCount ?? 0) + 1) * 2 - (a + b) });
  }
  // 고를 곳끼리 붙어 있으면(같은 건물·같은 거리의 다른 이름) 하나만: "고질라 로드"·"토호빌딩 고질라"
  const picked: PlanCandidate[] = [];
  for (const { cand } of scored.sort((x, y) => y.score - x.score)) {
    if (picked.some((q) => distanceM(q.place.location, cand.place.location) < SWAP_APART_M)) continue;
    picked.push(cand);
  }
  return picked;
}

export type SwapResult = { options: SwapOption[]; calls: { kakao: number; google: number; tourApi: number; routes: number } };

/**
 * dayNo일차의 candidateId 칸을 바꿀 곳(검증 통과한 것만, 최대 SWAP_OPTIONS곳). 꼭 갈 곳·숙소·교통은 바꾸지 않음([]).
 * 일정에 없는 칸이면 SwapInputError
 */
export async function swapPlace(
  c: TripConditions,
  plan: TripPlan,
  dayNo: number,
  candidateId: string,
  /** 테스트용: 후보 모으기를 바꿔 끼움 */
  deps: { collect?: typeof collectSwapCandidates } = {},
): Promise<SwapResult> {
  if (!c.destination) throw new SwapInputError('missing_conditions');
  const day = plan.days.find((d) => d.day === dayNo);
  const at = day?.items.findIndex((i) => i.candidateId === candidateId) ?? -1;
  const frame = dayFrames(c).find((f) => f.day === dayNo);
  if (!day || at < 0 || !frame) throw new SwapInputError('not_found');
  const cur = day.items[at];
  const kind = swapKindOf(cur.place.category);
  const calls = { kakao: 0, google: 0, tourApi: 0, routes: 0 };
  if (swapBlocked(cur) || !kind) return { options: [], calls };

  const rates = budgetRates(c);
  const pool = await (deps.collect ?? collectSwapCandidates)(c, cur.place.location, kind);
  calls.kakao += pool.calls.kakao;
  calls.google += pool.calls.google;
  const cands = pool.candidates.map((x) => ({ ...x, id: swapId(x) }));
  const tries = rankSwaps(cands, { plan, day, at, c }).slice(0, SWAP_TRIES);
  if (!tries.length) return { options: [], calls };

  const domestic = c.destination.isDomestic;
  const byCar = c.localTransport === 'rental_car' || c.localTransport === 'taxi';
  const rest = restWindows(c.notes);
  const skeletonDay: SkeletonDay & { point?: string } = { ...frame, areas: day.areas, theme: day.theme, ...(day.point ? { point: day.point } : {}), mustVisit: [] };
  const base = (): DraftItem[] =>
    day.items.map((it) => ({ candidate: { ...itemToCandidate(it), id: it.candidateId, area: null }, start: toMin(it.start), minutes: it.minutes, ...itemText(it) }));
  // 바뀌지 않은 구간(장소 사이·공항·역)은 지금 일정 값으로 채워 둠
  const seeded = (items: DraftItem[]): LegCache => {
    const cache: LegCache = new Map();
    day.items.forEach((it, i) => {
      if (it.legToNext && i + 1 < day.items.length) cache.set(legCacheKey(items[i].candidate, items[i + 1].candidate), planLegToRoute(it.legToNext));
    });
    const anchorOf = (kind: string | undefined) => (kind && kind !== 'lodging' ? [plan.anchors?.arrive, plan.anchors?.depart].find((a) => a?.kind === kind) ?? null : null);
    const from = anchorOf(day.fromAnchor?.kind);
    const to = anchorOf(day.toAnchor?.kind);
    if (from && day.fromAnchor) cache.set(legCacheKey(anchorCandidate(from, domestic), items[0].candidate), planLegToRoute(day.fromAnchor.leg));
    if (to && day.toAnchor) cache.set(legCacheKey(items.at(-1)!.candidate, anchorCandidate(to, domestic)), planLegToRoute(day.toAnchor.leg));
    return cache;
  };
  const dayScore = (issues: PlanIssue[]) => issueScore(issues.filter((i) => i.day === dayNo));
  const before = dayScore(validatePlan(plan.days, c));

  const tried = await Promise.all(
    tries.map(async (cand): Promise<SwapOption | null> => {
      const items = base();
      const cache = seeded(items);
      const why = fillWhy(cand, { prev: items[at - 1]?.candidate ?? null, next: items[at + 1]?.candidate ?? null, start: items[at].start, rest, byCar });
      items[at] = { candidate: { ...cand, place: { ...cand.place } }, start: items[at].start, minutes: items[at].minutes, why };
      try {
        const done = await finishDays(c, [{ frame: skeletonDay, items }], cache, plan.anchors ?? null);
        calls.tourApi += done.tourCalls;
        calls.routes += done.routeCalls;
        const next = done.days[0];
        const placed = next?.items.find((i) => i.candidateId === cand.id);
        // 시간표에서 빠진 곳이 생기거나 새 곳이 그 시각에 닫혀 있으면 안 씀
        if (!next || !placed || next.items.length !== day.items.length || placed.hours === 'closed') return null;
        const days = plan.days.map((d) => (d.day === dayNo ? next : d));
        const issues = validatePlan(days, c);
        const blamed = issues.some((i) => i.day === dayNo && i.kind !== 'anchor_far' && i.candidateIds.includes(cand.id));
        if (blamed || dayScore(issues) > before) return null;
        const budget = estimateBudget(c, days, plan.lodging, { rates: await rates, override: plan.budget?.override });
        return { candidateId: cand.id, day: next, budget, issues };
      } catch (e) {
        console.warn('[plan-swap] 바꿀 곳 확인 실패', cand.place.name, String(e));
        return null;
      }
    }),
  );
  return { options: tried.filter((x): x is SwapOption => x != null).slice(0, SWAP_OPTIONS), calls };
}
