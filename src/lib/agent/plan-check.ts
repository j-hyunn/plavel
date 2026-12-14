import 'server-only';
import type { ChatAi } from './ai';
import { aiJson, type AiUsage } from './llm';
import { normalizePlan, placeKey, planDayLine, roughLeg, toMin, type DraftItem, type PlanCandidate, type PlanChecks, type PlanDay, type PlanDraft, type PlanItem } from './plan';
import { buildPlanPrompt, finishDays, PLAN_SCHEMA, type LegCache } from './plan-ai';
import { distanceM } from '@/lib/places/geo';
import type { TripConditions } from './conditions';
import type { SkeletonDay, TripSkeleton } from './skeleton';
import { issueScore, validatePlan, type PlanIssue } from './validate';

/**
 * 코드 검증과 1회 다시 짜기 (WBS 3.5, PRD "검증에 실패하면 한 번 다시 짜요").
 * 1. 검증(validate.ts): 영업시간 밖, 한 구간 60분 초과, 하루 이동 합계, 덜 걷는 일정의 긴 도보
 * 2. 문제가 있으면 그날만 AI로 한 번 다시 짬. 후보는 처음과 같은 목록(국내는 이제 TourAPI 영업시간이 붙어 있음),
 *    문제 목록을 번호와 함께 주고 나머지 칸은 그대로 두게 함. 문제가 줄었을 때만 받아들임
 * 3. 그래도 영업시간 밖인 곳은 코드가 뺌(꼭 갈 곳은 남기고 알림). 그래서 영업시간 정보가 있는 곳의 충돌은 0이 됨
 * 4. 그래도 이동이 기준을 넘는 날은 이동을 가장 많이 늘리는 곳부터 하루 2곳까지 뺌(꼭 갈 곳 제외, 하루 2곳은 남김).
 * 꼭 갈 곳끼리 멀어서 생기는 이동 문제는 빼지 않고 남은 문제로 알립니다(checks.issues).
 * 수정 때 사용자가 이번에 넣어 달라고 한 곳(pinned)도 꼭 갈 곳처럼 다시 짜기·이동 줄이기에서 남기고 다른 곳을 뺍니다
 * (3.7 검수: 요청한 곳이 검증에서 빠져 "바꿨어요"가 거짓이 됨). 영업시간 밖이면 갈 수 없으니 그때는 뺍니다.
 * 생성(plan-ai.ts)과 수정(plan-revise.ts)이 같이 씁니다. 수정 때는 고친 날만 넘어옵니다.
 */

export type CheckInput = {
  c: TripConditions;
  /** 검사할 날의 뼈대(days와 같은 날들) */
  skeleton: TripSkeleton;
  candidates: PlanCandidate[];
  days: PlanDay[];
  ai: ChatAi;
  cache: LegCache;
  /** 이번 검사 밖의 날(수정 때 고정된 날). 프롬프트에 "고정된 날"로 보임 */
  fixedLines?: string[];
  /** 검사 밖의 날에 이미 있는 꼭 갈 곳(다시 붙이지 않음) */
  placedMustVisit?: string[];
  /** 수정 때 이번 요청으로 새로 들어온 곳(placeKey). 다시 짜기·이동 줄이기에서 빼지 않음 */
  pinned?: string[];
  /** false면 AI 다시 짜기 없이 코드 수정만 */
  rewrite?: boolean;
  timeoutMs?: number;
};

export type CheckResult = {
  days: PlanDay[];
  checks: PlanChecks;
  usage: AiUsage | null;
  tourCalls: number;
  routeCalls: number;
  droppedOvertime: number;
  ms: number;
};

const issueLine = (i: PlanIssue) => `- ${i.candidateIds.length ? `${i.candidateIds.join('→')} ` : ''}${i.message}${i.mustVisit ? ' (★꼭 갈 곳)' : ''}`;

export async function checkAndFix(input: CheckInput): Promise<CheckResult> {
  const t0 = Date.now();
  const { c, candidates, ai, cache } = input;
  const pinned = new Set(input.pinned ?? []);
  const isPinned = (it: { place: PlanItem['place'] }) => pinned.has(placeKey(it.place));
  let days = input.days;
  let usage: AiUsage | null = null;
  let tourCalls = 0;
  let routeCalls = 0;
  let droppedOvertime = 0;
  const first = validatePlan(days, c);
  const rewritten: number[] = [];
  let rejected: string | null = null;

  // 2. 한 번 다시 짜기
  if (first.length && input.rewrite !== false) {
    const editable = days.filter((d) => d.kind !== 'travel');
    // 꼭 갈 곳이 쉬는 날에 걸렸으면 다른 날로 옮길 수 있게 모든 날을 같이 짬
    const moveMust = first.some((i) => i.kind === 'hours' && i.mustVisit);
    const target = new Set(moveMust ? editable.map((d) => d.day) : first.map((i) => i.day));
    const keepDays = days.filter((d) => !target.has(d.day));
    const keepKeys = new Set(keepDays.flatMap((d) => d.items.map((i) => placeKey(i.place))));
    const pool = candidates.filter((x) => !keepKeys.has(placeKey(x.place)));
    const sub: TripSkeleton = { ...input.skeleton, days: input.skeleton.days.filter((d) => target.has(d.day)) };
    const placed = new Set([...(input.placedMustVisit ?? []), ...keepDays.flatMap((d) => d.items.map((i) => i.mustVisit).filter((m): m is string => Boolean(m)))]);
    const idOf = new Map(pool.map((x) => [placeKey(x.place), x.id]));
    const { system, user } = buildPlanPrompt(c, sub, pool, {
      mode: 'fix',
      message: [
        ...first.filter((i) => target.has(i.day)).map(issueLine),
        ...pinnedLine(days.filter((d) => target.has(d.day)), pinned, idOf),
        // 후보 줄엔 거리가 없어서, 이동 문제를 풀 수 있게 그날 동선에서 가까운 후보를 거리와 함께 줌
        ...days.filter((d) => target.has(d.day)).map((d) => nearbyLine(d, pool)),
      ]
        .filter(Boolean)
        .join('\n'),
      current: days.filter((d) => target.has(d.day)).map((d) => planDayLine(d, (it) => idOf.get(placeKey(it.place)), { legs: true })),
      fixed: [...(input.fixedLines ?? []), ...keepDays.map((d) => planDayLine(d))],
    });
    try {
      const gen = await aiJson<PlanDraft>({ structured: true, name: 'trip_plan', system, user, schema: PLAN_SCHEMA, maxTokens: 6000, timeoutMs: input.timeoutMs ?? 45_000 }, ai);
      usage = gen.usage;
      const draft = normalizePlan(gen.data, sub, pool, { mustVisit: c.mustVisit.filter((m) => !placed.has(m)) });
      const done = await finishDays(c, draft.days, cache);
      tourCalls += done.tourCalls;
      routeCalls += done.routeCalls;
      const before = days.filter((d) => target.has(d.day));
      const mustCount = (ds: PlanDay[]) => ds.reduce((s, d) => s + d.items.filter((i) => i.mustVisit).length, 0);
      const pinCount = (ds: PlanDay[]) => ds.reduce((s, d) => s + d.items.filter(isPinned).length, 0);
      const scoreAfter = issueScore(validatePlan(done.days, c));
      const scoreBefore = issueScore(validatePlan(before, c));
      if (!done.days.every((d) => d.kind === 'travel' || d.items.length > 0)) rejected = '다시 짠 날이 비어 버림';
      else if (mustCount(done.days) < mustCount(before)) rejected = '꼭 갈 곳이 빠짐';
      else if (pinCount(done.days) < pinCount(before)) rejected = '요청한 곳이 빠짐';
      else if (scoreAfter >= scoreBefore) rejected = `문제가 줄지 않음(${scoreBefore} → ${scoreAfter})`;
      if (!rejected) {
        const byDay = new Map(done.days.map((d) => [d.day, d]));
        days = days.map((d) => byDay.get(d.day) ?? d);
        rewritten.push(...[...target].sort((a, b) => a - b));
        droppedOvertime += done.droppedOvertime;
      }
    } catch (e) {
      // 다시 짜기가 실패해도 처음 일정 + 코드 수정으로 계속
      rejected = `다시 짜기 호출 실패: ${String(e).slice(0, 80)}`;
      console.warn('[plan-check] 다시 짜기 실패, 코드 수정만', String(e));
    }
  }

  // 3. 그래도 영업시간 밖인 곳은 뺌(꼭 갈 곳 제외). 빠진 자리는 구간·시간표를 다시 맞춤
  const byId = new Map(candidates.map((x) => [x.id, x]));
  const frames = new Map<number, SkeletonDay>(input.skeleton.days.map((d) => [d.day, d]));
  const byCar = c.localTransport === 'rental_car' || c.localTransport === 'taxi';
  /** 날마다 뺄 곳을 고르면 남은 곳으로 다시 맞춤. 뺀 장소 이름을 돌려줌 */
  const dropAndRedo = async (pick: (d: PlanDay) => PlanItem[]): Promise<string[]> => {
    const names: string[] = [];
    const redo: Array<{ frame: SkeletonDay; items: DraftItem[] }> = [];
    for (const d of days) {
      const drop = pick(d);
      const frame = frames.get(d.day);
      if (!drop.length || !frame) continue;
      const rest = d.items.filter((it) => !drop.includes(it));
      // 후보에서 못 찾는 곳이 있으면(있을 수 없음) 그날은 건드리지 않음
      const items = rest.map((it) => {
        const cand = byId.get(it.candidateId);
        return cand && placeKey(cand.place) === placeKey(it.place) ? { candidate: cand, start: toMin(it.start), minutes: it.minutes, why: it.why } : null;
      });
      if (items.some((x) => !x) || !items.length) continue;
      names.push(...drop.map((it) => it.place.name));
      redo.push({ frame, items: items as DraftItem[] });
    }
    if (!redo.length) return names;
    const done = await finishDays(c, redo, cache);
    tourCalls += done.tourCalls;
    routeCalls += done.routeCalls;
    droppedOvertime += done.droppedOvertime;
    const byDay = new Map(done.days.map((d) => [d.day, d]));
    days = days.map((d) => byDay.get(d.day) ?? d);
    return names;
  };
  const removed = await dropAndRedo((d) => d.items.filter((it) => it.hours === 'closed' && !it.mustVisit && it.place.openingHours));

  // 4. 그래도 이동이 기준을 넘으면 이동을 가장 많이 늘리는 곳부터 뺌(하루 최대 2곳)
  const trimmed: string[] = [];
  for (let round = 0; round < 2; round++) {
    const moving = new Set(validatePlan(days, c).filter((i) => i.kind === 'leg_long' || i.kind === 'day_travel').map((i) => i.day));
    if (!moving.size) break;
    const names = await dropAndRedo((d) => {
      if (!moving.has(d.day)) return [];
      const worst = travelOutlier(d.items, byCar, pinned);
      return worst ? [worst] : [];
    });
    if (!names.length) break;
    trimmed.push(...names);
  }

  return {
    days,
    checks: { found: first.length, rewritten, removed, trimmed, rejected, issues: validatePlan(days, c) },
    usage,
    tourCalls,
    routeCalls,
    droppedOvertime,
    ms: Date.now() - t0,
  };
}

/** 다시 짜기 프롬프트: 이번 수정에서 사용자가 넣어 달라고 한 곳은 남기고 다른 곳을 바꾸게 함 */
function pinnedLine(days: PlanDay[], pinned: ReadonlySet<string>, idOf: Map<string, string>): string[] {
  const ids = days.flatMap((d) => d.items.filter((i) => pinned.has(placeKey(i.place))).map((i) => idOf.get(placeKey(i.place)))).filter(Boolean);
  return ids.length ? [`- ${ids.join(', ')}은 사용자가 이번에 넣어 달라고 한 곳이야. 빼지 말고, 이동 문제는 다른 곳을 빼거나 바꾸거나 순서를 바꿔서 풀어.`] : [];
}

/** 하루에 최소로 남길 장소 수 */
const KEEP_AT_LEAST = 2;

/** 영상에 이만큼 이상 나온 곳은 다른 곳을 먼저 뺌(광안리해수욕장처럼 그 도시 대표 장소) */
const PROTECT_MENTIONS = 5;

/**
 * 빼면 이동이 가장 많이 줄어드는 곳(꼭 갈 곳·수정 때 요청한 곳 제외). 줄어드는 양 = 앞 구간 + 뒤 구간 - 앞뒤를 바로 잇는 대략 시간.
 * 영상에 많이 나온 곳(PROTECT_MENTIONS)은 다른 곳으로 안 될 때만 고름.
 * 남는 곳이 KEEP_AT_LEAST보다 적어지거나 줄어드는 게 없으면 null.
 */
export function travelOutlier(items: PlanItem[], byCar: boolean, pinned: ReadonlySet<string> = new Set()): PlanItem | null {
  if (items.length <= KEEP_AT_LEAST) return null;
  const scored = items
    .map((it, i) => {
      const prev = items[i - 1];
      const next = items[i + 1];
      const before = (prev?.legToNext?.durationMin ?? 0) + (next ? it.legToNext?.durationMin ?? 0 : 0);
      const bridge = prev && next ? Math.round(roughLeg(prev.place.location, next.place.location, byCar).durationSec / 60) : 0;
      return { it, saved: before - bridge };
    })
    .filter((x) => !x.it.mustVisit && !pinned.has(placeKey(x.it.place)) && x.saved > 0)
    .sort((a, b) => b.saved - a.saved);
  const famous = (it: PlanItem) => (it.youtube?.mentions ?? 0) >= PROTECT_MENTIONS;
  return (scored.find((x) => !famous(x.it)) ?? scored[0])?.it ?? null;
}

/** 그날 동선 가운데(꼭 갈 곳이 있으면 그곳)에서 가까운 후보 12곳. 예: "2일차 동선에서 가까운 후보: p3 0.4km, p9 1.2km…" */
export function nearbyLine(d: PlanDay, pool: PlanCandidate[], n = 12): string {
  const anchor = d.items.filter((i) => i.mustVisit);
  const pts = (anchor.length ? anchor : d.items).map((i) => i.place.location);
  if (!pts.length) return '';
  const center = { lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length };
  const near = pool
    .map((x) => ({ x, km: distanceM(center, x.place.location) / 1000 }))
    .sort((a, b) => a.km - b.km)
    .slice(0, n)
    .map(({ x, km }) => `${x.id} ${km < 10 ? km.toFixed(1) : Math.round(km)}km`);
  return `- ${d.day}일차 동선에서 가까운 후보(직선거리): ${near.join(', ')}`;
}
