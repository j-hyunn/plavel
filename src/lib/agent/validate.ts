/**
 * 일정 코드 검증 (WBS 3.5). AI 판단이 아니라 코드로 확인합니다(PRD "규칙 검증").
 * 기준은 docs/test-scenarios.md 공통 통과 기준 5·6(2026-12-09 제현 확정):
 *  - 영업시간: 영업시간 정보가 있는 곳은 방문 시각이 영업시간 안
 *  - 무리한 이동: 도시 안 한 구간 60분 이하, 하루 이동 합계 2시간 이하(아이·부모님 동반 1시간 30분 이하),
 *    부모님 동반·걷기 약하게는 도보 한 구간 15분 이하. 도시 간 이동(KTX·고속버스·항공)은 일정 구간이 아니라 세지 않음
 *  - 낮잠: 메모의 낮잠·휴식 시간(restWindows)에 장소에 머물지 않음(이동은 차 안 낮잠으로 봄). 시간표가 먼저 피하고, 여기선 안전망
 *  - 먹는 곳: 식당 하루 3곳(반나절·저녁 2곳), 카페 2곳(반나절·저녁 1곳), 먹는 곳 3곳 연속 금지(MEAL_LIMITS)
 *  - 밤에 가는 곳: 야시장·야경·바는 17시 뒤에(nightOnly)
 *  - 같은 메뉴: 규카츠·라멘처럼 대표 메뉴가 같은 식당은 여행 전체에 한 번(menuRepeats)
 *  - 아이 동반 하루 장소 수: 식당 빼고 막내 4살 이하 3곳·7살 이하 4곳까지(시나리오 문서: 제주 5살 3~4곳, 오키나와 7살·3살 2~3곳)
 * 실패하면 plan-check.ts가 그날만 한 번 다시 짭니다. 예산은 다시 짜서 풀 문제가 아니라 경고·줄일 방법으로(budget.ts).
 * 브라우저에서도 씁니다. 서버 전용 코드를 넣지 마세요.
 */
import { restWindows, type TripConditions } from './conditions';
import { menuKey, NIGHT_FROM, nightOnly, type PlanDay, type PlanItem } from './plan';
import type { OpeningHours, Weekday } from '@/lib/places/types';

export type PlanIssueKind = 'hours' | 'rest' | 'leg_long' | 'day_travel' | 'walk_long' | 'too_many' | 'meals' | 'menu' | 'night' | 'anchor_far' | 'empty';

/** 숙소 ↔ 그날 첫·마지막 장소 한쪽 이동이 이보다 길면 알림(숙소 위치가 대략값이라 다시 짜지는 않음, 3.7 검수 5번) */
export const ANCHOR_FAR_MIN = 60;

export type PlanIssue = {
  kind: PlanIssueKind;
  day: number;
  /** 사람이 읽는 한 줄(AI 다시 짜기 프롬프트·화면 알림에 씀). 예: "국립경주박물관: 월요일 휴관인데 1일차(월)에 넣음" */
  message: string;
  /** 문제가 된 장소의 후보 번호(구간이면 출발·도착 두 곳) */
  candidateIds: string[];
  /** 꼭 갈 곳이 걸렸는지(빼지 말고 옮겨야 함) */
  mustVisit: boolean;
  /** 이동 문제: 걸린 시간·기준(분) */
  minutes?: number;
  limit?: number;
};

export type TravelLimits = { legMin: number; dayMin: number; walkMin: number | null };

/** 도시 안 한 구간·하루 합계·도보 한 구간 기준(분) */
export function travelLimits(c: Pick<TripConditions, 'children' | 'seniors' | 'walking' | 'companion'>): TravelLimits {
  const easy = c.children.length > 0 || (c.seniors ?? 0) > 0 || c.companion === 'parents';
  const lowWalk = (c.seniors ?? 0) > 0 || c.companion === 'parents' || c.walking === 'low';
  return { legMin: 60, dayMin: easy ? 90 : 120, walkMin: lowWalk ? 15 : null };
}

/**
 * 아이 동반 하루 장소 수 상한(식당 빼고). 막내 4살 이하 3곳, 7살 이하(나이 모름 포함) 4곳, 그 위는 없음(null).
 * 식당은 점심·저녁이 늘 들어가서 셈에서 뺍니다(식당까지 세면 오키나와 3곳이 "명소 1 + 식사 2"가 됨). 3.7 검수 때 정함
 */
export function placeLimit(c: Pick<TripConditions, 'children'>): number | null {
  if (!c.children.length) return null;
  const youngest = Math.min(...c.children.map((a) => (a < 0 ? 5 : a)));
  return youngest <= 4 ? 3 : youngest <= 7 ? 4 : null;
}

/** 하루 장소 수에 세는 곳(식당 빼고) */
export const countsTowardLimit = (it: Pick<PlanItem, 'place'>) => it.place.category !== '식당';

/**
 * 하루 먹는 곳 상한(3.7 검수 6번). 식당은 점심·저녁 + 간식·야식 1곳, 카페는 하루 종일 2곳·반나절 1곳.
 * 먹는 곳(식당·카페)은 3곳 넘게 잇달아 두지 않음(지우펀 식당 3곳 연속, 호이안 하루 식당 4곳, 오사카 마지막 날 카페·디저트만이던 문제).
 */
export const MEAL_LIMITS: Record<'full' | 'half' | 'evening', { meals: number; cafes: number }> = {
  full: { meals: 3, cafes: 2 },
  half: { meals: 2, cafes: 1 },
  evening: { meals: 2, cafes: 1 },
};
/** 먹는 곳을 잇달아 둘 수 있는 수 */
export const FOOD_STREAK_MAX = 2;
export const isFood = (it: Pick<PlanItem, 'place'>) => it.place.category === '식당' || it.place.category === '카페';

/** 먹는 곳 상한을 넘는 점(사람이 읽는 글). 없으면 빈 목록 */
export function mealProblems(items: Array<Pick<PlanItem, 'place'>>, kind: PlanDay['kind']): string[] {
  if (kind === 'travel') return [];
  const lim = MEAL_LIMITS[kind];
  const out: string[] = [];
  const meals = items.filter((i) => i.place.category === '식당').length;
  const cafes = items.filter((i) => i.place.category === '카페').length;
  if (meals > lim.meals) out.push(`식당 ${meals}곳(하루 ${lim.meals}곳까지)`);
  if (cafes > lim.cafes) out.push(`카페 ${cafes}곳(${kind === 'full' ? '하루' : '반나절'} ${lim.cafes}곳까지)`);
  let run: string[] = [];
  for (const it of [...items, null]) {
    if (it && isFood(it)) {
      run.push(it.place.name);
      continue;
    }
    if (run.length > FOOD_STREAK_MAX) out.push(`${run.join(' → ')} 먹는 곳 ${run.length}곳 연속(${FOOD_STREAK_MAX}곳까지)`);
    run = [];
  }
  return out;
}

const DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
const hm = (s: string) => `${s.slice(0, 2)}:${s.slice(2)}`;

export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() as Weekday;

/** 그 요일 영업시간 글. 예: "11:00~15:00, 17:00~21:00", 쉬는 날이면 null */
export function hoursOn(h: OpeningHours, weekday: Weekday): string | null {
  if (h.closedDays?.includes(weekday)) return null;
  if (h.alwaysOpen) return '24시간';
  const ps = h.periods.filter((p) => p.day === weekday);
  return ps.length ? ps.map((p) => `${hm(p.open)}~${hm(p.close)}`).join(', ') : null;
}

function hoursIssue(d: PlanDay, it: PlanItem): PlanIssue | null {
  if (it.hours !== 'closed' || !it.place.openingHours) return null;
  const wd = weekdayOf(d.date);
  const open = hoursOn(it.place.openingHours, wd);
  const when = `${d.day}일차(${DAY_KO[wd]}) ${it.start}~${it.end}`;
  const message = open
    ? `${it.place.name}: ${when}에 넣었는데 그날 영업 ${open}`
    : `${it.place.name}: ${DAY_KO[wd]}요일 쉬는 곳인데 ${d.day}일차(${DAY_KO[wd]})에 넣음`;
  return { kind: 'hours', day: d.day, message, candidateIds: [it.candidateId], mustVisit: Boolean(it.mustVisit) };
}

type ValidateConditions = Pick<TripConditions, 'children' | 'seniors' | 'walking' | 'companion'> & { notes?: string[] };

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** 하루 검증. 이동만 하는 날은 문제 없음, 일정이 있어야 하는 날이 비면 문제(empty) */
export function validateDay(d: PlanDay, c: ValidateConditions): PlanIssue[] {
  if (d.kind === 'travel') return [];
  // 늦게 도착한 날(evening)은 비어도 숙소로 바로 가면 됨(영업시간 밖 식당을 남기는 것보다 나음, 3.7 검수)
  if (!d.items.length && d.kind === 'evening') return [];
  if (!d.items.length) return [{ kind: 'empty', day: d.day, message: `${d.day}일차(${d.start ?? ''}~${d.end ?? ''})가 비었음. 그 시간에 여는 곳으로 채워야 함`, candidateIds: [], mustVisit: false }];
  const lim = travelLimits(c);
  const rest = restWindows(c.notes ?? []);
  const out: PlanIssue[] = [];
  let total = 0;
  d.items.forEach((it, i) => {
    const h = hoursIssue(d, it);
    if (h) out.push(h);
    const s = toMinutes(it.start);
    const e = toMinutes(it.end);
    const r = rest.find((w) => s < w.end && e > w.start);
    if (nightOnly(it.place) && s < NIGHT_FROM) out.push({ kind: 'night', day: d.day, message: `${it.place.name}: 밤에 가는 곳인데 ${d.day}일차 ${it.start}에 넣음(17시 뒤로)`, candidateIds: [it.candidateId], mustVisit: Boolean(it.mustVisit) });
    if (r) out.push({ kind: 'rest', day: d.day, message: `${it.place.name}: ${d.day}일차 ${it.start}~${it.end}가 ${r.label} 시간(${clock(r.start)}~${clock(r.end)})과 겹침`, candidateIds: [it.candidateId], mustVisit: Boolean(it.mustVisit) });
    const leg = it.legToNext;
    const next = d.items[i + 1];
    if (!leg || !next) return;
    total += leg.durationMin;
    const ids = [it.candidateId, next.candidateId];
    const must = Boolean(it.mustVisit || next.mustVisit);
    if (leg.durationMin > lim.legMin) {
      out.push({ kind: 'leg_long', day: d.day, message: `${it.place.name} → ${next.place.name} 이동 ${leg.durationMin}분(한 구간 ${lim.legMin}분 넘음)`, candidateIds: ids, mustVisit: must, minutes: leg.durationMin, limit: lim.legMin });
    }
    if (lim.walkMin != null && leg.mode === 'walk' && leg.durationMin > lim.walkMin) {
      out.push({ kind: 'walk_long', day: d.day, message: `${it.place.name} → ${next.place.name} 도보 ${leg.durationMin}분(덜 걷는 일정은 ${lim.walkMin}분까지)`, candidateIds: ids, mustVisit: must, minutes: leg.durationMin, limit: lim.walkMin });
    }
  });
  // 숙소에서 하루를 시작·끝내는 구간. 공항·역 구간은 도착·출발 시각에 맞춰 시간표가 이미 조정함
  for (const [a, where] of [[d.fromAnchor, '첫 장소'], [d.toAnchor, '마지막 장소']] as const) {
    if (a?.kind !== 'lodging' || a.leg.durationMin <= ANCHOR_FAR_MIN) continue;
    const place = where === '첫 장소' ? d.items[0] : d.items.at(-1)!;
    out.push({
      kind: 'anchor_far',
      day: d.day,
      message: `${a.name} ↔ ${where} ${place.place.name} 약 ${a.leg.durationMin}분(숙소 한쪽 ${ANCHOR_FAR_MIN}분 넘음)`,
      candidateIds: [place.candidateId],
      mustVisit: Boolean(place.mustVisit),
      minutes: a.leg.durationMin,
      limit: ANCHOR_FAR_MIN,
    });
  }
  const meal = mealProblems(d.items, d.kind);
  if (meal.length) out.push({ kind: 'meals', day: d.day, message: `${d.day}일차 ${meal.join(', ')}`, candidateIds: [], mustVisit: false });
  const cap = placeLimit(c);
  const counted = d.items.filter(countsTowardLimit).length;
  if (cap != null && counted > cap) {
    out.push({ kind: 'too_many', day: d.day, message: `${d.day}일차 장소 ${counted}곳(식당 빼고, 아이 동반은 하루 ${cap}곳까지)`, candidateIds: [], mustVisit: false, minutes: counted, limit: cap });
  }
  if (total > lim.dayMin) {
    out.push({
      kind: 'day_travel',
      day: d.day,
      message: `${d.day}일차 이동 합계 ${fmtMin(total)}(하루 ${fmtMin(lim.dayMin)}까지)`,
      candidateIds: [],
      mustVisit: false,
      minutes: total,
      limit: lim.dayMin,
    });
  }
  return out;
}

export function validatePlan(days: PlanDay[], c: ValidateConditions): PlanIssue[] {
  return [...days.flatMap((d) => validateDay(d, c)), ...menuRepeats(days)];
}

/**
 * 같은 메뉴(menuKey) 식당이 여행에 두 번 이상 나오면 뒤에 나온 곳마다 문제(3.7 검수 6번 뒤: 오사카 규카츠 3끼).
 * 다른 가게라도 메뉴가 같으면 겹친 것으로 봄. 메뉴를 모르는 곳은 세지 않음
 */
export function menuRepeats(days: PlanDay[]): PlanIssue[] {
  const first = new Map<string, { day: number; name: string }>();
  const out: PlanIssue[] = [];
  for (const d of [...days].sort((a, b) => a.day - b.day)) {
    for (const it of d.items) {
      const menu = menuKey(it.place);
      if (!menu) continue;
      const f = first.get(menu);
      if (!f) {
        first.set(menu, { day: d.day, name: it.place.name });
        continue;
      }
      out.push({ kind: 'menu', day: d.day, message: `${it.place.name}: ${menu}가 ${f.day}일차 ${f.name}과 겹침(같은 메뉴는 여행에 한 번, 다른 메뉴 식당으로)`, candidateIds: [it.candidateId], mustVisit: Boolean(it.mustVisit) });
    }
  }
  return out;
}

/** 다시 짠 결과가 나아졌는지 비교할 때 쓰는 무게. 영업시간 충돌이 가장 무거움 */
const WEIGHT: Record<PlanIssueKind, number> = { hours: 3, empty: 3, rest: 2, leg_long: 2, day_travel: 2, walk_long: 1, too_many: 1, meals: 1, menu: 1, night: 2, anchor_far: 1 };
export const issueScore = (issues: PlanIssue[]) => issues.reduce((s, i) => s + WEIGHT[i.kind], 0);

/** 하루 이동 합계(분) */
export const dayTravelMin = (d: PlanDay) => d.items.reduce((s, it) => s + (it.legToNext?.durationMin ?? 0), 0);

export function fmtMin(m: number): string {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h}시간${r ? ` ${r}분` : ''}` : `${r}분`;
}

