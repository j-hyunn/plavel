import 'server-only';
import type { ChatAi } from './ai';
import { aiJson, type AiUsage } from './llm';
import { itemText, menuKey, minStayMin, NIGHT_FROM, nightOnly, normalizePlan, sameName, placeKey, planDayLine, roughLeg, toMin, type DraftItem, type PlanCandidate, type PlanChecks, type PlanDay, type PlanDraft, type PlanItem, type TripAnchors } from './plan';
import type { RestWindow } from './conditions';
import type { TravelLimits } from './validate';
import type { OpeningHours, Weekday } from '@/lib/places/types';
import { buildPlanPrompt, finishDays, PLAN_SCHEMA, type LegCache } from './plan-ai';
import { distanceM } from '@/lib/places/geo';
import type { TripConditions } from './conditions';
import type { SkeletonDay, TripSkeleton } from './skeleton';
import { countsTowardLimit, isFood, issueScore, MEAL_LIMITS, mealProblems, placeLimit, travelLimits, validateDay, validatePlan, type PlanIssue } from './validate';
import { restWindows } from './conditions';

/**
 * 코드 검증과 1회 다시 짜기 (WBS 3.5, PRD "검증에 실패하면 한 번 다시 짜요").
 * 1. 검증(validate.ts): 영업시간 밖, 한 구간 60분 초과, 하루 이동 합계, 덜 걷는 일정의 긴 도보
 * 2. 문제가 있으면 그날만 AI로 한 번 다시 짬. 후보는 처음과 같은 목록(국내는 이제 TourAPI 영업시간이 붙어 있음),
 *    문제 목록을 번호와 함께 주고 나머지 칸은 그대로 두게 함. 문제가 줄었을 때만 받아들임
 * 3. 그래도 영업시간 밖인 곳은 코드가 뺌(꼭 갈 곳은 남기고 알림). 그래서 영업시간 정보가 있는 곳의 충돌은 0이 됨
 * 4. 그래도 이동이 기준을 넘는 날은 이동을 가장 많이 늘리는 곳부터 하루 2곳까지 뺌(꼭 갈 곳·대표 장소 제외, 하루 2곳은 남김).
 * 5. 아이 동반 하루 장소 수(식당 빼고)를 넘는 날은 영상에 덜 나온 곳부터 뺌(꼭 갈 곳·요청한 곳·대표 장소 제외)
 * 6. 뺀 자리 등으로 90분 넘게 빈 시간은 아직 안 쓴 후보 중 앞뒤 장소와 가깝고 그 시간에 여는 관광지·카페·쇼핑으로 채움
 *    (하루 2곳까지, 하루 장소 수·이동 기준 안, 채워서 문제가 늘면 안 채움). 3.7 검수 4번: 뺀 자리가 3~5시간 비어 있었음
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
  /** 날마다 시작·끝 공항·역·숙소(구간·시간 조정, 3.7 검수 5번) */
  anchors?: TripAnchors | null;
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
  // 숙소에서 먼 날(anchor_far)은 숙소 위치가 대략값이라 그것만으로는 다시 짜지 않음(다른 문제로 다시 짤 때 같이 보임)
  const fixable = first.filter((i) => i.kind !== 'anchor_far');
  if (fixable.length && input.rewrite !== false) {
    const editable = days.filter((d) => d.kind !== 'travel');
    // 꼭 갈 곳이 쉬는 날에 걸렸으면 다른 날로 옮길 수 있게 모든 날을 같이 짬
    const moveMust = fixable.some((i) => i.kind === 'hours' && i.mustVisit);
    const target = new Set(moveMust ? editable.map((d) => d.day) : fixable.map((i) => i.day));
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
    }, input.anchors);
    try {
      const gen = await aiJson<PlanDraft>({ structured: true, name: 'trip_plan', system, user, schema: PLAN_SCHEMA, maxTokens: 6000, timeoutMs: input.timeoutMs ?? 45_000 }, ai);
      usage = gen.usage;
      const draft = normalizePlan(gen.data, sub, pool, { mustVisit: c.mustVisit.filter((m) => !placed.has(m)) });
      const done = await finishDays(c, draft.days, cache, input.anchors);
      tourCalls += done.tourCalls;
      routeCalls += done.routeCalls;
      const before = days.filter((d) => target.has(d.day));
      const mustCount = (ds: PlanDay[]) => ds.reduce((s, d) => s + d.items.filter((i) => i.mustVisit).length, 0);
      const pinCount = (ds: PlanDay[]) => ds.reduce((s, d) => s + d.items.filter(isPinned).length, 0);
      // 같은 메뉴 겹침은 다른 날과 같이 봐야 해서 여행 전체로 비교
      const doneBy = new Map(done.days.map((d) => [d.day, d]));
      const scoreAfter = issueScore(validatePlan(days.map((d) => doneBy.get(d.day) ?? d), c));
      const scoreBefore = issueScore(validatePlan(days, c));
      if (!done.days.every((d) => d.kind === 'travel' || d.kind === 'evening' || d.items.length > 0)) rejected = '다시 짠 날이 비어 버림';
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
  /** 코드가 뺀 곳(빈 시간 채우기에서 다시 넣지 않음) */
  const droppedKeys = new Set<string>();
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
        return cand && placeKey(cand.place) === placeKey(it.place) ? { candidate: cand, start: toMin(it.start), minutes: it.minutes, ...itemText(it) } : null;
      });
      // 다 빼면 빈 날이 되므로 건드리지 않음. 늦게 도착한 날(evening)은 비어도 됨
      if (items.some((x) => !x) || (!items.length && d.kind !== 'evening')) continue;
      names.push(...drop.map((it) => it.place.name));
      for (const it of drop) droppedKeys.add(placeKey(it.place));
      redo.push({ frame, items: items as DraftItem[] });
    }
    await redoDays(redo);
    return names;
  };
  /** 고친 장소 목록으로 그날 구간·시간표·영업시간을 다시 맞춤 */
  const redoDays = async (redo: Array<{ frame: SkeletonDay; items: DraftItem[] }>): Promise<PlanDay[]> => {
    if (!redo.length) return [];
    const done = await finishDays(c, redo, cache, input.anchors);
    tourCalls += done.tourCalls;
    routeCalls += done.routeCalls;
    droppedOvertime += done.droppedOvertime;
    const byDay = new Map(done.days.map((d) => [d.day, d]));
    // 장소만 고친 날은 그날 설명(point)을 그대로 둠
    days = days.map((d) => {
      const nd = byDay.get(d.day);
      return nd ? { ...nd, point: nd.point ?? d.point } : d;
    });
    return done.days;
  };
  const draftOf = (d: PlanDay): DraftItem[] | null => {
    const items = d.items.map((it) => {
      const cand = byId.get(it.candidateId);
      return cand && placeKey(cand.place) === placeKey(it.place) ? { candidate: cand, start: toMin(it.start), minutes: it.minutes, ...itemText(it) } : null;
    });
    return items.some((x) => !x) ? null : (items as DraftItem[]);
  };
  const removed = await dropAndRedo((d) => d.items.filter((it) => it.hours === 'closed' && !it.mustVisit && it.place.openingHours));

  // 3-2. 빼면 빈 날이 돼서 남은 영업시간 밖 장소(짧은 출발일의 아침 식당 하나 등)는 그 시각에 여는 가까운 곳으로 바꿈.
  // 식당은 같은 시각의 다른 식당(menuSwap), 그 밖은 그날 지역 후보로 채움(fillGap). 바꿔도 그날 문제가 줄지 않으면 그대로 두고 남은 문제로 알림
  const replaced: string[] = [];
  {
    const rest = restWindows(c.notes);
    const taken = new Set([...days.flatMap((d) => d.items.map((i) => placeKey(i.place))), ...droppedKeys]);
    for (const d of days) {
      const closed = d.items.filter((it) => it.hours === 'closed' && !it.mustVisit && !isPinned(it) && it.place.openingHours);
      const frame = frames.get(d.day);
      const base = closed.length ? draftOf(d) : null;
      if (!frame || !base) continue;
      let draft = base;
      const names: string[] = [];
      // 식당: 같은 자리에서 바꿈(순서·시각 그대로). 메뉴 겹침은 이 식당 말고 여행 전체 메뉴로 봄
      const menus = new Set(days.flatMap((x) => x.items.filter((i) => !closed.includes(i)).map((i) => menuKey(i.place)).filter((m): m is string => Boolean(m))));
      const stillClosed: PlanItem[] = [];
      for (const it of closed) {
        const at = d.items.indexOf(it);
        const sub = it.place.category === '식당' ? menuSwap(draft, at, d.date, candidates, taken, menus, { byCar, rest }) : null;
        if (!sub) {
          stillClosed.push(it);
          continue;
        }
        draft = sub.items;
        taken.add(placeKey(sub.added.place));
        const m = menuKey(sub.added.place);
        if (m) menus.add(m);
        names.push(`${it.place.name} → ${sub.added.place.name}`);
      }
      // 그 밖(식당인데 바꿀 곳이 없을 때 포함): 빼고 남은 시간을 그날 지역의 여는 곳으로 채움
      if (stillClosed.length) {
        const keys = new Set(stillClosed.map((it) => placeKey(it.place)));
        let rest2 = draft.filter((x) => !keys.has(placeKey(x.candidate.place)));
        for (let k = 0; k < stillClosed.length; k++) {
          const pick = fillGap(rest2, { ...frame, start: d.start ?? frame.start, end: d.end ?? frame.end }, candidates, taken, { byCar, rest, cap: placeLimit(c), limits: travelLimits(c) });
          if (!pick) break;
          rest2 = pick.items;
          taken.add(placeKey(pick.added.place));
          names.push(`${stillClosed[k].place.name} → ${pick.added.place.name}`);
        }
        // 하나도 못 채웠으면 빈 날이 되므로 손대지 않음
        if (!rest2.length) continue;
        draft = rest2;
      }
      if (!names.length) continue;
      const before = issueScore(validateDay(d, c));
      const prev = days;
      const [after] = await redoDays([{ frame, items: draft }]);
      if (!after || !after.items.length || issueScore(validateDay(after, c)) >= before) {
        days = prev;
        continue;
      }
      for (const it of closed) droppedKeys.add(placeKey(it.place));
      replaced.push(...names);
    }
  }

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

  // 5. 아이 동반 하루 장소 수(식당 빼고)를 넘으면 영상에 덜 나온 곳부터 뺌
  const cap = placeLimit(c);
  if (cap != null) {
    trimmed.push(
      ...(await dropAndRedo((d) => {
        const extra = d.items.filter(countsTowardLimit).length - cap;
        if (extra <= 0) return [];
        return d.items
          .filter((it) => countsTowardLimit(it) && !it.mustVisit && !isPinned(it) && !isFamous(it))
          .sort((a, b) => (a.youtube?.mentions ?? 0) - (b.youtube?.mentions ?? 0) || (a.place.rating ?? 0) - (b.place.rating ?? 0))
          .slice(0, extra);
      })),
    );
  }

  // 5-2. 먹는 곳 상한(식당·카페 수, 3곳 연속)을 넘으면 덜 알려진 곳부터 뺌(3.7 검수 6번). 빈 자리는 6이 관광지로 채움
  trimmed.push(...(await dropAndRedo((d) => mealExtras(d.items, d.kind, (it) => Boolean(it.mustVisit) || isPinned(it) || Boolean(it.youtube?.userVideo) || isFamous(it)))));

  // 5-3. 같은 메뉴(규카츠·라멘 등)가 겹치면 가장 알려진 한 곳만 두고 나머지는 가까운 다른 메뉴 식당으로 바꿈(빼면 끼니가 비어서).
  // 바꿀 곳이 없거나 바꿔서 그날 문제가 늘면 그대로 두고 남은 문제로 알림
  const swapped: string[] = [];
  {
    const keepMenu = (it: PlanItem) => Boolean(it.mustVisit) || isPinned(it) || Boolean(it.youtube?.userVideo);
    const rank = (it: PlanItem) => (keepMenu(it) ? 1e6 : 0) + (it.youtube?.mentions ?? 0) * 10 + (it.place.rating ?? 4) + Math.min(it.place.ratingCount ?? 0, 20_000) / 10_000;
    const groups = new Map<string, Array<{ day: number; it: PlanItem }>>();
    for (const d of days) for (const it of d.items) {
      const m = menuKey(it.place);
      if (m) groups.set(m, [...(groups.get(m) ?? []), { day: d.day, it }]);
    }
    const menus = new Set(groups.keys());
    const taken = new Set([...days.flatMap((d) => d.items.map((i) => placeKey(i.place))), ...droppedKeys]);
    for (const [, list] of groups) {
      if (list.length < 2) continue;
      for (const { day, it } of [...list].sort((a, b) => rank(b.it) - rank(a.it)).slice(1)) {
        if (keepMenu(it)) continue;
        const d = days.find((x) => x.day === day);
        const frame = frames.get(day);
        const draft = d && draftOf(d);
        if (!d || !frame || !draft) continue;
        const at = d.items.indexOf(it);
        const sub = menuSwap(draft, at, d.date, candidates, taken, menus, { byCar, rest: restWindows(c.notes) });
        if (!sub) continue;
        const before = issueScore(validateDay(d, c));
        const prev = days;
        const [after] = await redoDays([{ frame, items: sub.items }]);
        if (!after || issueScore(validateDay(after, c)) > before || !after.items.some((i) => placeKey(i.place) === placeKey(sub.added.place))) {
          days = prev;
          continue;
        }
        taken.add(placeKey(sub.added.place));
        const m = menuKey(sub.added.place);
        if (m) menus.add(m);
        swapped.push(`${it.place.name} → ${sub.added.place.name}`);
      }
    }
  }

  // 5-4. 그래도 낮에 들어간 야시장·야경·바는 그날 맨 뒤 18시 뒤로 옮김(3.7 검수 7번). 그날이 일찍 끝나 못 옮기면 뺌(꼭 갈 곳은 남기고 알림)
  const moved: string[] = [];
  for (const d of days) {
    if (!d.items.some((it) => nightOnly(it.place) && toMin(it.start) < NIGHT_FROM)) continue;
    const frame = frames.get(d.day);
    const draft = draftOf(d);
    if (!frame || !draft) continue;
    const end = toMin(d.end ?? frame.end ?? '21:00');
    const next = nightToEvening(draft, end);
    const before = issueScore(validateDay(d, c));
    const prev = days;
    const [after] = await redoDays([{ frame, items: next.items }]);
    if (!after || issueScore(validateDay(after, c)) >= before) {
      days = prev;
      continue;
    }
    for (const it of next.dropped) droppedKeys.add(placeKey(it.candidate.place));
    trimmed.push(...next.dropped.map((it) => it.candidate.place.name));
    moved.push(...next.moved.map((it) => it.candidate.place.name));
  }

  // 6. 90분 넘게 빈 시간을 가까운 후보로 채움(하루 2곳까지). 채워서 그날 문제가 늘면 되돌림
  const filled: string[] = [];
  const used = new Set([...days.flatMap((d) => d.items.map((i) => placeKey(i.place))), ...droppedKeys]);
  const rest = restWindows(c.notes);
  for (const d of days) {
    const frame = frames.get(d.day);
    if (d.kind === 'travel' || !frame?.start || !frame.end) continue;
    const base = draftOf(d);
    if (!base) continue;
    const before = issueScore(validateDay(d, c));
    let draft = base;
    const names: string[] = [];
    for (let k = 0; k < FILL_PER_DAY; k++) {
      // 공항·역 구간 때문에 늦게 시작·일찍 끝난 날은 그 시간 안에서만 채움
      const pick = fillGap(draft, { ...frame, start: d.start ?? frame.start, end: d.end ?? frame.end }, candidates, used, { byCar, rest, cap, limits: travelLimits(c) });
      if (!pick) break;
      draft = pick.items;
      used.add(placeKey(pick.added.place));
      names.push(pick.added.place.name);
    }
    if (!names.length) continue;
    const prev = days;
    const [after] = await redoDays([{ frame, items: draft }]);
    if (!after || issueScore(validateDay(after, c)) > before || after.items.length <= d.items.length) {
      days = prev; // 되돌림
      continue;
    }
    filled.push(...names.filter((n) => after.items.some((i) => i.place.name === n)));
  }

  // 7. 고른 이유의 "바나힐 근처"처럼 같은 날 다른 곳 근처라는 말이 3km 넘게 틀리면 그 말을 뗌(3.7 검수 7번)
  const anchorRefs = [input.anchors?.arrive, input.anchors?.depart, input.anchors?.lodging].filter((a): a is NonNullable<typeof a> => Boolean(a)).map((a) => ({ name: a.name, location: a.location }));
  // 7-2. "placeholder"·빈칸 같은 AI 자리표시 글은 코드가 아는 사실로 다시 씀(3.7 검수 9번: 슈리성 설명이 "placeholder")
  const rest7 = restWindows(c.notes);
  days = days.map((d) => ({
    ...d,
    items: d.items.map((it, i) => {
      const why = fixNearClaim(it, [...d.items.map((x) => x.place), ...anchorRefs]);
      const cand = byId.get(it.candidateId);
      if (!placeholderWhy(why) || !cand) return { ...it, why };
      const near = (k: number) => (d.items[k] ? byId.get(d.items[k].candidateId) ?? null : null);
      return { ...it, why: it.mustVisit ? '꼭 가고 싶다고 하신 곳' : fillWhy(cand, { prev: near(i - 1), next: near(i + 1), start: toMin(it.start), rest: rest7, byCar }) };
    }),
  }));

  return {
    days,
    checks: { found: first.length, rewritten, removed, trimmed, filled, swapped, replaced, moved, rejected, issues: validatePlan(days, c) },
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

/** 빈 시간으로 보는 길이(분). 낮잠 시간은 빼고 셈 */
export const GAP_MIN = 90;
/** 하루에 채우는 최대 곳 수 */
const FILL_PER_DAY = 2;
/** 채울 곳까지 한 구간 대략 이동 최대(분) */
const FILL_LEG_MAX = 30;
const FILL_CATEGORIES = new Set(['관광지', '카페', '쇼핑']);

type FillOpts = { byCar: boolean; rest: RestWindow[]; cap: number | null; limits: TravelLimits };

/**
 * 하루 일정(번호·원하는 시각)에서 가장 긴 빈 시간을 찾아, 아직 안 쓴 후보 중 앞뒤 장소와 가까운 곳 하나를 넣은 새 목록.
 * 식당은 넣지 않음(식사 몰림). 카페는 그날 상한(MEAL_LIMITS)까지, 먹는 곳 3곳 연속이 되면 안 넣음. 영업시간을 알면 그 시간에 여는 곳만. 넣을 곳이 없으면 null.
 * 이동은 대략값(roughLeg)으로 고르고, 실제 구간은 부르는 쪽이 다시 계산해 문제가 늘면 되돌립니다.
 */
export function fillGap(items: DraftItem[], frame: Pick<SkeletonDay, 'start' | 'end' | 'date'> & { areas?: string[]; kind?: SkeletonDay['kind'] }, pool: PlanCandidate[], used: ReadonlySet<string>, o: FillOpts): { items: DraftItem[]; added: PlanCandidate } | null {
  if (!frame.start || !frame.end) return null;
  if (o.cap != null && items.filter((i) => countsTowardLimit(i.candidate)).length >= o.cap) return null;
  const rough = (a: PlanCandidate, b: PlanCandidate) => Math.ceil(roughLeg(a.place.location, b.place.location, o.byCar).durationSec / 60);
  const ends = items.map((it) => it.start + it.minutes);
  // 빈 시간: [앞 장소 끝(+이동), 다음 장소 시작] 또는 그날 시작~첫 장소. 낮잠과 겹치는 부분은 잘라 큰 쪽만
  type Gap = { at: number; from: number; to: number };
  const gaps: Gap[] = [];
  const push = (at: number, from: number, to: number) => {
    let pieces = [[from, to]];
    for (const r of o.rest) pieces = pieces.flatMap(([a, b]) => (r.end <= a || r.start >= b ? [[a, b]] : [[a, Math.min(b, r.start)], [Math.max(a, r.end), b]].filter(([x, y]) => y > x)));
    for (const [a, b] of pieces) if (b - a >= GAP_MIN) gaps.push({ at, from: a, to: b });
  };
  // 빈 날(다시 짜도 비었음)은 그날 뼈대 지역 후보로 처음부터
  if (!items.length) push(0, toMin(frame.start), toMin(frame.end));
  else push(0, toMin(frame.start), items[0].start);
  for (let i = 0; i < items.length - 1; i++) {
    const leg = rough(items[i].candidate, items[i + 1].candidate);
    push(i + 1, ends[i], items[i + 1].start - leg);
  }
  if (!gaps.length) return null;
  const gap = gaps.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
  const prev = items[gap.at - 1]?.candidate ?? null;
  const next = items[gap.at]?.candidate ?? null;
  const cafes = items.filter((i) => i.candidate.place.category === '카페').length;
  const cafeCap = frame.kind && frame.kind !== 'travel' ? MEAL_LIMITS[frame.kind].cafes : 2;
  const mealBefore = frame.kind ? mealProblems(items.map((i) => i.candidate), frame.kind).length : 0;
  const addedCafe = items.some((i) => (i as { filled?: boolean }).filled && i.candidate.place.category === '카페');
  const nextToCafe = prev?.place.category === '카페' || next?.place.category === '카페';
  const areas = new Set(frame.areas ?? []);
  const weekday = frame.date ? (new Date(`${frame.date}T00:00:00Z`).getUTCDay() as Weekday) : null;
  let best: { cand: PlanCandidate; start: number; minutes: number; score: number } | null = null;
  for (const cand of pool) {
    const cat = cand.place.category;
    if (!FILL_CATEGORIES.has(cat) || used.has(placeKey(cand.place)) || cand.mustVisit) continue;
    if (cat === '카페' && (cafes >= cafeCap || addedCafe || nextToCafe)) continue;
    // 식당 사이에 카페를 넣어 먹는 곳 3곳 연속이 되지 않게(3.7 검수 6번)
    if (cat === '카페' && frame.kind && mealProblems([...items.slice(0, gap.at), { candidate: cand }, ...items.slice(gap.at)].map((i) => i.candidate), frame.kind).length > mealBefore) continue;
    if (!items.length && !(cand.area && areas.has(cand.area))) continue;
    const a = prev ? rough(prev, cand) : 0;
    const b = next ? rough(cand, next) : 0;
    if (a > FILL_LEG_MAX || b > FILL_LEG_MAX || a + b > o.limits.legMin) continue;
    const start = gap.from + (prev ? a : 0);
    const room = gap.to - start - (next ? b : 0);
    // 놀이공원·수족관처럼 오래 머무는 곳은 그 시간이 다 들어갈 때만(정글리아를 50분으로 넣던 문제, 3.7 검수)
    const need = minStayMin(cand.place);
    if (need != null && room < need) continue;
    const minutes = need != null ? Math.min(need + 30, room) : Math.min(cat === '카페' ? 50 : 90, room);
    if (minutes < 40) continue;
    const h = cand.place.openingHours;
    if (h && weekday != null && !openFor(h, weekday, start, minutes)) continue;
    // 영상에 많이 나온 곳·이동이 짧은 곳 먼저
    const score = (cand.youtube?.mentions ?? 0) * 10 + (cand.place.rating ?? 4) * 5 - (a + b) + (cat === '카페' ? 0 : 10);
    if (!best || score > best.score) best = { cand, start, minutes, score };
  }
  if (!best) return null;
  const added: DraftItem & { filled: true } = { filled: true, candidate: best.cand, start: best.start, minutes: best.minutes, why: fillWhy(best.cand, { prev, next, start: best.start, rest: o.rest, byCar: o.byCar }) };
  return { items: [...items.slice(0, gap.at), added, ...items.slice(gap.at)], added: best.cand };
}

/** 밤에 가는 곳을 옮길 때 원하는 시작(18:00) */
const NIGHT_START = 18 * 60;

/**
 * 낮(17시 전)에 들어간 밤에 가는 곳을 그날 맨 뒤로 옮긴 새 목록. 시작은 18시로 두고 실제 시각은 시간표가 맞춤.
 * 그날 끝(end)까지 30분도 못 머물면 옮기지 않고 뺌(꼭 갈 곳은 그대로 둠)
 */
export function nightToEvening(items: DraftItem[], end: number): { items: DraftItem[]; moved: DraftItem[]; dropped: DraftItem[] } {
  const late = items.filter((it) => nightOnly(it.candidate.place) && it.start < NIGHT_FROM);
  if (!late.length) return { items, moved: [], dropped: [] };
  const fits = end - NIGHT_START >= 30;
  const moved = fits ? late : [];
  const dropped = fits ? [] : late.filter((it) => !it.candidate.mustVisit);
  const rest = items.filter((it) => !late.includes(it) || (!fits && it.candidate.mustVisit));
  return { items: [...rest, ...moved.map((it) => ({ ...it, start: NIGHT_START }))], moved, dropped };
}

// "공항 쪽으로 가는 길"처럼 방향(쪽으로·근처로)은 근처라는 주장이 아님
const NEAR_CLAIM = /([^\s,·]+(?: [^\s,·]+)?) ?(근처|가까운|인근|옆|지역|쪽|일대)(?!으로|로)\s*/g;
/** 근처라는 말이 틀렸다고 보는 거리 */
const NEAR_CLAIM_M = 3000;

/**
 * 고른 이유에서 같은 날 다른 곳·공항·숙소 "근처·가까운·지역" 같은 말이 3km 넘게 틀리면 그 말만 뗌.
 * 예: "바나힐 근처 평점 높은 베트남 식당"(실제 택시 53분) → "평점 높은 베트남 식당", "공항에서 가까운 대형 수족관" → "대형 수족관".
 * refs(같은 날 장소·공항·역·숙소) 이름과 맞는 말만 봄(모르는 지명은 그대로)
 */
export function fixNearClaim(it: Pick<PlanItem, 'why' | 'place'>, refs: Array<{ name: string; location: PlanItem['place']['location'] }>): string {
  const stem = (w: string) => w.replace(/(에서|에서도|의|과|와|랑)$/, '');
  return it.why.replace(NEAR_CLAIM, (whole, words: string) => {
    const parts = words.split(' ');
    const tries = parts.length > 1 ? [words, parts[1]] : [words];
    for (const w0 of tries) {
      const w = stem(w0);
      if (w.length < 2) continue;
      const ref = refs.find((x) => x.name !== it.place.name && sameName(w, x.name));
      if (ref) return distanceM(ref.location, it.place.location) > NEAR_CLAIM_M ? (w0 === words ? '' : `${parts[0]} `) : whole;
    }
    return whole;
  }).trim() || it.why;
}

/** AI가 이유 대신 넣은 자리표시 글(빈칸·placeholder·TBD·영어만) */
export function placeholderWhy(why: string): boolean {
  const t = why.trim();
  if (t.length < 2) return true;
  if (/placeholder|\btbd\b|\btodo\b|lorem|^n\/?a$|^why$|^reason$|^-+$|^\.+$/i.test(t)) return true;
  // 한글이 하나도 없는 문장(영어 설명)
  return !/[가-힣]/.test(t) && /[a-z]{3,} [a-z]{3,}/i.test(t);
}

/** 메뉴가 겹친 식당을 바꿀 곳까지 대략 이동 최대(분). 동선이 크게 바뀌지 않게 */
const SWAP_LEG_MAX = 15;

/**
 * 하루 일정의 at번째 식당을 같은 시각에 여는, 가까운(대략 15분 안) 다른 메뉴 식당으로 바꾼 새 목록(3.7 검수 6번 뒤).
 * 메뉴를 모르는 식당도 고름(겹침으로 세지 않음). 영상에 많이 나오고 평점 높고 가까운 곳 먼저. 없으면 null
 */
export function menuSwap(items: DraftItem[], at: number, date: string | null, pool: PlanCandidate[], used: ReadonlySet<string>, menus: ReadonlySet<string>, o: { byCar: boolean; rest: RestWindow[] }): { items: DraftItem[]; added: PlanCandidate } | null {
  const cur = items[at];
  if (!cur) return null;
  const weekday = date ? (new Date(`${date}T00:00:00Z`).getUTCDay() as Weekday) : null;
  let best: { cand: PlanCandidate; score: number } | null = null;
  for (const cand of pool) {
    if (cand.place.category !== '식당' || cand.mustVisit || used.has(placeKey(cand.place))) continue;
    const m = menuKey(cand.place);
    if (m && menus.has(m)) continue;
    const leg = Math.ceil(roughLeg(cur.candidate.place.location, cand.place.location, o.byCar).durationSec / 60);
    if (leg > SWAP_LEG_MAX) continue;
    const h = cand.place.openingHours;
    if (h && weekday != null && !openFor(h, weekday, cur.start, cur.minutes)) continue;
    const score = (cand.youtube?.mentions ?? 0) * 10 + (cand.place.rating ?? 4) * 5 - leg;
    if (!best || score > best.score) best = { cand: cand, score };
  }
  if (!best) return null;
  const why = fillWhy(best.cand, { prev: items[at - 1]?.candidate ?? null, next: items[at + 1]?.candidate ?? null, start: cur.start, rest: o.rest, byCar: o.byCar });
  return { items: items.map((x, i) => (i === at ? { candidate: best.cand, start: cur.start, minutes: cur.minutes, why } : x)), added: best.cand };
}

/** 식사 시간대(점심 11:00~14:00, 저녁 17:30~20:30에 시작). 상한을 넘을 때 이 시간대 밖의 식당부터 뺌 */
const inMealTime = (start: string) => {
  const m = toMin(start);
  return (m >= 660 && m <= 840) || (m >= 1050 && m <= 1230);
};

/**
 * 먹는 곳 상한(MEAL_LIMITS·3곳 연속)을 맞추려고 뺄 곳. keep(꼭 갈 곳·요청한 곳·넣은 영상·대표 장소)은 빼지 않음.
 * 식당이 많으면 식사 시간대 밖 → 영상·평점 낮은 순, 카페가 많으면 영상·평점 낮은 카페, 연속이면 그 줄의 카페·식사 시간대 밖부터.
 * 더 뺄 수 있는 곳이 없으면 거기서 멈춤(남은 문제로 알림).
 */
export function mealExtras(items: PlanItem[], kind: PlanDay['kind'], keep: (it: PlanItem) => boolean): PlanItem[] {
  if (kind === 'travel') return [];
  const lim = MEAL_LIMITS[kind];
  const drop: PlanItem[] = [];
  const score = (it: PlanItem) => (it.youtube?.mentions ?? 0) * 10 + (it.place.rating ?? 4) + (it.place.category === '식당' && inMealTime(it.start) ? 100 : 0);
  const lowest = (xs: PlanItem[]) => xs.filter((x) => !keep(x)).sort((a, b) => score(a) - score(b))[0];
  for (let guard = 0; guard < items.length; guard++) {
    const left = items.filter((it) => !drop.includes(it));
    if (!mealProblems(left, kind).length) break;
    const meals = left.filter((i) => i.place.category === '식당');
    const cafes = left.filter((i) => i.place.category === '카페');
    let pick: PlanItem | undefined;
    if (meals.length > lim.meals) pick = lowest(meals);
    if (!pick && cafes.length > lim.cafes) pick = lowest(cafes);
    if (!pick) {
      // 가장 앞의 3곳 넘는 연속 줄에서 하나
      let run: PlanItem[] = [];
      for (const it of [...left, null]) {
        if (it && isFood(it)) {
          run.push(it);
          continue;
        }
        if (run.length > 2) {
          pick = lowest(run.filter((x) => x.place.category === '카페')) ?? lowest(run);
          if (pick) break;
        }
        run = [];
      }
    }
    if (!pick) break;
    drop.push(pick);
  }
  return drop;
}

/** 그 시각부터 머무는 동안 계속 열려 있는지. 요일별 시간을 모르면(쉬는 요일만 앎) 연 것으로 봄 */
export function openFor(h: OpeningHours, weekday: Weekday, start: number, minutes: number): boolean {
  if (h.closedDays?.includes(weekday)) return false;
  if (h.alwaysOpen || !h.periods.length) return true;
  const hm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(2));
  return h.periods
    .filter((p) => p.day === weekday)
    .some((p) => {
      const o = hm(p.open);
      const c = hm(p.close) <= o ? hm(p.close) + 1440 : hm(p.close);
      return o <= start && start + minutes <= c;
    });
}

/** 구글 primaryType → 짧은 한국어 종류(채운 곳 설명용). 없으면 공통 분류 */
const GOOGLE_KIND: Record<string, string> = {
  shinto_shrine: '신사', buddhist_temple: '사찰', hindu_temple: '사원', church: '성당', place_of_worship: '사원',
  museum: '박물관', art_museum: '미술관', art_gallery: '갤러리', history_museum: '박물관', science_museum: '과학관', childrens_museum: '어린이 박물관',
  park: '공원', national_park: '공원', garden: '정원', botanical_garden: '식물원', zoo: '동물원', aquarium: '수족관', amusement_park: '놀이공원', amusement_center: '놀이공원', theme_park: '테마파크', water_park: '물놀이 공원',
  beach: '해변', scenic_spot: '풍경 명소', observation_deck: '전망대', historical_landmark: '유적', historical_place: '유적', monument: '기념물', castle: '성', plaza: '광장', cultural_landmark: '명소',
  market: '시장', shopping_mall: '쇼핑몰', department_store: '백화점', book_store: '서점', gift_shop: '기념품 가게',
  cafe: '카페', coffee_shop: '카페', bakery: '빵집', dessert_shop: '디저트 가게', tea_house: '찻집', ice_cream_shop: '아이스크림 가게',
};

/** 장소 종류 한 낱말. 카카오는 분류 마지막 단계(예: "여행 > 관광,명소 > 오름" → 오름), 구글은 primaryType 사전 */
export function placeKind(p: Pick<PlanCandidate['place'], 'provider' | 'category' | 'categoryDetail'>): string {
  const d = p.categoryDetail ?? '';
  if (p.provider === 'kakao' && d.includes('>')) {
    const last = d.split('>').pop()!.trim();
    if (last && !/,/.test(last) && last.length <= 8) return last;
  }
  if (p.provider === 'google' && GOOGLE_KIND[d]) return GOOGLE_KIND[d];
  return p.category === '관광지' ? '명소' : p.category === '쇼핑' ? '쇼핑 거리' : p.category;
}

/**
 * 코드가 채운 곳의 고른 이유(AI를 다시 부르지 않음). 아는 사실만 씀: 영상 수 또는 평점, 장소 종류, 앞 장소와 이어지는 말, 거리.
 * 예: "영상 3개에 나온 오름, 식사 뒤 2.4km", "평점 4.6 신사, 낮잠 뒤 걸어서 8분", "평점 4.4 공원, 다음 곳까지 1.2km"
 */
export function fillWhy(c: PlanCandidate, ctx: { prev: PlanCandidate | null; next: PlanCandidate | null; start: number; rest: RestWindow[]; byCar: boolean }): string {
  const kind = menuKey(c.place) ?? placeKind(c.place);
  const head = c.youtube && !c.youtube.userVideo && c.youtube.mentions > 0
    ? `영상 ${c.youtube.mentions}개에 나온 ${kind}`
    : c.place.rating != null
      ? `평점 ${c.place.rating} ${kind}`
      : `${c.area ? `${c.area} ` : ''}${kind}`;
  const from = ctx.prev ?? ctx.next;
  if (!from) return c.area ? `${head}, 그날 지역 안` : head;
  // 1km 미만은 도보 계산값이라 분으로, 그 위는 실제 구간(아래 줄에 보임)과 어긋나지 않게 직선거리로
  const leg = roughLeg(from.place.location, c.place.location, ctx.byCar);
  const km = distanceM(from.place.location, c.place.location) / 1000;
  const how = leg.mode === 'walk' ? `걸어서 ${Math.max(1, Math.round(leg.durationSec / 60))}분` : `${km < 10 ? km.toFixed(1) : Math.round(km)}km`;
  const afterNap = ctx.rest.some((r) => Math.abs(ctx.start - r.end) <= 30);
  const when = !ctx.prev
    ? '다음 곳까지'
    : afterNap
      ? '낮잠 뒤'
      : ctx.prev.place.category === '식당'
        ? '식사 뒤'
        : ctx.prev.place.category === '카페'
          ? '카페 뒤'
          : '앞 장소에서';
  return `${head}, ${when} ${how}`;
}

/** 하루에 최소로 남길 장소 수 */
const KEEP_AT_LEAST = 2;

/** 영상에 이만큼 이상 나온 곳은 빼지 않음(광안리해수욕장처럼 그 도시 대표 장소) */
const PROTECT_MENTIONS = 5;
/** 구글 리뷰가 이만큼 이상인 곳도 빼지 않음(해외는 유튜브 장소가 적어서. 츄라우미 수족관·후시미 이나리 등). 3.7 검수 때 정함 */
const PROTECT_REVIEWS = 10_000;

/** 그 도시 대표 장소: 이동 줄이기·장소 수 맞추기에서 빼지 않고, 그래도 기준을 넘으면 남은 문제로 알림 */
export const isFamous = (it: Pick<PlanItem, 'youtube' | 'place'>) => (it.youtube?.mentions ?? 0) >= PROTECT_MENTIONS || (it.place.ratingCount ?? 0) >= PROTECT_REVIEWS;

/**
 * 빼면 이동이 가장 많이 줄어드는 곳(꼭 갈 곳·수정 때 요청한 곳 제외). 줄어드는 양 = 앞 구간 + 뒤 구간 - 앞뒤를 바로 잇는 대략 시간.
 * 대표 장소(isFamous: 영상 5개·구글 리뷰 1만 개 이상)는 고르지 않음. 3.7 검수 전엔 다른 곳이 없으면 골라서 오키나와 츄라우미 수족관이 빠졌음.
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
  return scored.find((x) => !isFamous(x.it))?.it ?? null;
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
