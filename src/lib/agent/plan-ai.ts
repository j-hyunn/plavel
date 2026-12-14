import 'server-only';
import { cityInfo } from '@/lib/places/cities';
import { distanceM, WALK_COMPUTE_UNDER_M, walkingLeg } from '@/lib/places/geo';
import { googleRoute } from '@/lib/places/google';
import { checkOpen } from '@/lib/places/hours';
import { routeBetween } from '@/lib/places/route';
import { isTourApiConfigured, lookupDomesticHours } from '@/lib/places/tour-api';
import type { RouteLeg, Weekday } from '@/lib/places/types';
import { planAi, type ChatAi } from './ai';
import { collectCandidates } from './candidates';
import { easyPace, formatWon, type TripConditions } from './conditions';
import { aiJson, type AiUsage } from './llm';
import {
  legKey,
  normalizePlan,
  roughLeg,
  schedulePlanDay,
  toPlanLeg,
  toTime,
  youtubeUrl,
  type DraftItem,
  type NormalizedDraft,
  type PlanCandidate,
  type PlanDay,
  type PlanDraft,
  type RawCandidate,
  type TripPlan,
} from './plan';
import { dayLine, type DayFrame, type TripSkeleton } from './skeleton';

/**
 * 일정 생성 (WBS 3.4). 후보 모으기 → AI가 번호로 고르고 순서·시간 정하기 → 코드가 맞추기 → 이동 구간 → 시간표 → 영업시간 표시.
 * 모델은 운영 gpt-6.1-terra(결정 14), 개발 Claude(`planAi()`).
 */

const str = { type: 'string' };
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

export const PLAN_SCHEMA = obj({
  days: {
    type: 'array',
    items: obj({
      day: { type: 'integer' },
      items: { type: 'array', items: obj({ id: str, start: str, minutes: { type: 'integer' }, why: str }) },
    }),
  },
  reply: str,
});

const RULES = `너는 여행 계획 서비스의 "일정 짜기" 단계야. 날짜별 지역 뼈대와 장소 후보 목록을 받아, 날마다 갈 곳과 시간을 JSON으로 돌려줘.
- 장소는 반드시 후보 목록의 번호(p1, p2…)로만 골라. 목록에 없는 장소를 만들거나 번호를 지어내지 마. 같은 장소를 두 번 넣지 마.
- 그날 지역(뼈대)에 있는 후보를 먼저 써. 지역이 "?"인 후보는 이름·분류로 판단하되 하루 동선이 짧게. 순서는 이동이 짧아지게.
- 하루 구성: full(하루 종일)은 5~7곳(점심·저녁 식당 각 1곳, 카페 0~1곳 포함), half(반나절)는 3~4곳, evening(저녁만)은 식당·야식 1~2곳. travel(이동만)인 날은 items를 [].
- 덜 걷는 일정(아이·부모님 동반, 걷기 low)이면 하루 장소를 한두 곳 줄이고 머무는 시간을 넉넉히.
- 시간: start는 "HH:MM"(현지 시각), 그날 시작~끝 안에서. 점심 11:30~13:30, 저녁 18:00~20:00 사이에 식당. minutes는 머무는 시간(관광지 60~150, 식당 50~80, 카페 30~60). 장소 사이 이동 시간(보통 15~30분)을 비워 둬.
- 쉬는 요일이 적힌 곳은 그 요일에 넣지 마. 영업시간이 적힌 곳은 그 시간 안에.
- ★ 표시(꼭 갈 곳)는 뼈대가 정한 날에 꼭 넣어.
- "넣은 영상" 표시는 사용자가 직접 넣은 영상에 나온 곳이야. 가장 먼저, 되도록 많이 넣어. 뼈대 지역과 달라도 하루 동선이 짧게 묶이는 날에 넣어.
- 유튜브 영상에 여러 번 나온 곳(영상 N개)을 우선하되, 관심사와 예산에 맞게 골라.
- 메모(예: 낮잠 13~15시)가 있으면 그 시간은 비워 둬.
- why: 고른 이유 한 줄(25자 안팎, 해요체 아님, 예: "영상 4개에 나온 돼지국밥집", "넣은 영상에 나온 카페").
- reply: 사용자에게 할 말 1~2문장. 해요체, 짧고 다정하게, 느낌표 아껴서. 일정의 큰 흐름을 말해.`;

const KIND_TEXT: Record<DayFrame['kind'], string> = { full: 'full', half: 'half', evening: 'evening', travel: 'travel(이동만)' };
const DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

function conditionLines(c: TripConditions): string[] {
  const people = [
    `${c.travelers ?? 2}명`,
    c.children.length ? `아이 ${c.children.map((a) => (a < 0 ? '나이 모름' : `${a}살`)).join('·')}` : null,
    c.seniors ? `60대 이상 ${c.seniors}명` : null,
    c.companion,
  ].filter(Boolean);
  return [
    `도시: ${c.destination?.city}(${c.destination?.country})`,
    `인원: ${people.join(', ')}`,
    `걷기: ${c.walking ?? 'normal'}${easyPace(c) ? '(덜 걷는 일정)' : ''}`,
    `관심사: ${c.interests.join(', ') || '없음'}`,
    `현지 이동: ${c.localTransport ?? 'transit'}`,
    `예산: ${c.budget?.perPerson ? `1인 ${formatWon(c.budget.perPerson)}` : '정하지 않음'}`,
    c.notes.length ? `메모: ${c.notes.join(' / ')}` : null,
  ].filter((x): x is string => Boolean(x));
}

function hoursNote(p: PlanCandidate): string | null {
  const h = p.place.openingHours;
  if (!h) return null;
  if (h.alwaysOpen) return '24시간';
  const parts: string[] = [];
  if (h.closedDays?.length && h.closedDays.length < 7) parts.push(`${h.closedDays.map((d) => DAY_KO[d]).join('')} 휴무`);
  const p0 = h.periods[0];
  if (p0 && h.periods.every((x) => x.open === p0.open && x.close === p0.close)) parts.push(`${p0.open.slice(0, 2)}:${p0.open.slice(2)}~${p0.close.slice(0, 2)}:${p0.close.slice(2)}`);
  return parts.join(' ') || null;
}

/** 후보 한 줄. 예: "p3 | 식당 | 해운대 | 해운대암소갈비집 | 영상 4개 | 월 휴무 | ★4.5" */
export function candidateLine(p: PlanCandidate): string {
  return [
    p.id,
    p.place.category,
    p.area ?? '?',
    `${p.mustVisit ? '★' : ''}${p.place.name}`,
    p.place.categoryDetail ? p.place.categoryDetail.split('>').pop()!.trim() : null,
    p.youtube ? `${p.youtube.userVideo ? '넣은 영상' : `영상 ${p.youtube.mentions}개`}${p.youtube.note ? `(${p.youtube.note.slice(0, 30)})` : ''}` : null,
    hoursNote(p),
    p.place.rating != null ? `평점 ${p.place.rating}` : null,
    p.place.priceLevel != null ? `가격 ${'₩'.repeat(Math.max(1, p.place.priceLevel))}` : null,
  ]
    .filter(Boolean)
    .join(' | ');
}

/** 수정할 때 더 주는 것: 사용자 말, 고칠 날의 지금 일정(번호 포함), 손대지 않을 날 */
export type PlanRevision = { message: string; current: string[]; fixed: string[] };

const REVISE_RULES = `
수정 요청이야. 위 규칙에 더해:
- 아래 "고칠 날"만 짜. "고정된 날"은 바꾸지 않으니 그 장소를 다시 넣지 마.
- 요청과 상관없는 칸은 "고칠 날의 지금 일정"의 번호·시각을 그대로 둬. 요청한 부분만 바꿔.
- 빼 달라는 곳은 빼고, 새로 찾아 달라는 곳은 후보 목록에서 골라. 맞는 후보가 없으면 가장 가까운 대안을 고르고 reply에 솔직히 말해.
- 사용자가 영상을 넣으며 반영해 달라고 했으면 "넣은 영상" 표시 후보를 고칠 날에 되도록 많이 넣고, 동선이 맞지 않아 못 넣은 곳이 있으면 reply에 말해.
- reply: 무엇을 왜 바꿨는지 2문장 안팎. 새로 넣은 곳은 고른 이유(후보 줄에 있는 지역·영상 수·평점·종류, 요청과 맞는 점)를, 뺀 곳·옮긴 시각은 까닭을 짧게.
  후보 줄에 없는 사실(거리·걸리는 시간·전망·줄 서는 집 등)은 지어내지 마. 예: "둘째 날 저녁을 광안리 횟집으로 바꿨어요. 광안리 쪽이고 영상 3개에 나온 집이라 바다 쪽 저녁 동선에 맞춰 넣었어요."`;

export function buildPlanPrompt(c: TripConditions, skeleton: TripSkeleton, candidates: PlanCandidate[], revise?: PlanRevision) {
  const days = skeleton.days.map((d) => {
    const time = d.kind === 'travel' ? '이동만' : `${d.start}~${d.end}`;
    return `${dayLine(d)} | ${KIND_TEXT[d.kind]} ${time}${d.mustVisit.length ? ` | ★${d.mustVisit.join(', ')}` : ''}${d.theme ? ` | ${d.theme}` : ''}`;
  });
  const user = [
    '여행 조건',
    ...conditionLines(c),
    '',
    revise ? '고칠 날의 뼈대(날짜·요일·시간은 고정)' : '날짜별 뼈대(날짜·요일·시간은 고정)',
    ...days,
    skeleton.lodging ? `숙소 지역: ${skeleton.lodging.area}` : '',
    '',
    `장소 후보 ${candidates.length}곳 (번호 | 분류 | 지역 | 이름 | 세부 | 유튜브 | 영업 | 평점)`,
    ...candidates.map(candidateLine),
    ...(revise
      ? ['', '고정된 날(바꾸지 않음)', ...(revise.fixed.length ? revise.fixed : ['없음']), '', '고칠 날의 지금 일정', ...revise.current, '', `사용자의 수정 요청: ${revise.message}`]
      : []),
  ].join('\n');
  return { system: revise ? RULES + REVISE_RULES : RULES, user };
}

// ── 이동 구간 ─────────────────────────────────────────────

/** 현지 날짜·시각 → Date. 구글 대중교통 시간표에 씀. 100일 밖이면 같은 요일·시각의 다음 주로 당김 */
export function departureAt(date: string, time: string, timeZone: string, now = new Date()): Date {
  const naive = Date.parse(`${date}T${time}:00Z`);
  // 그 순간 현지 시각과 UTC 차이
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(naive));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  let at = naive - (local - naive);
  const week = 7 * 86_400_000;
  if (at > now.getTime() + 90 * 86_400_000 || at < now.getTime()) {
    const weeks = Math.ceil((now.getTime() - at) / week);
    at += weeks * week;
    if (at < now.getTime()) at += week;
  }
  return new Date(at);
}

type LegCtx = { domestic: boolean; country?: string; timeZone?: string; byCar: boolean; date: string };

/** 두 장소 사이 이동. 렌터카·택시면 차량, 아니면 대중교통(route.ts 규칙). 실패해도 추정값으로 */
async function legBetween(a: PlanCandidate, b: PlanCandidate, startMin: number, ctx: LegCtx): Promise<{ leg: RouteLeg; api: boolean }> {
  const from = { location: a.place.location, name: a.place.name };
  const to = { location: b.place.location, name: b.place.name };
  if (distanceM(from.location, to.location) < WALK_COMPUTE_UNDER_M) return { leg: walkingLeg(from.location, to.location, 'computed'), api: false };
  const departure = ctx.timeZone ? departureAt(ctx.date, toTime(startMin), ctx.timeZone) : undefined;
  try {
    if (ctx.byCar) {
      // 국내 차량 경로(카카오모빌리티)는 아직 없어 추정. 해외는 구글 차량 경로
      if (ctx.domestic) return { leg: roughLeg(from.location, to.location, true), api: false };
      return { leg: await googleRoute(from.location, to.location, 'drive', departure), api: true };
    }
    return { leg: await routeBetween(from, to, { domestic: ctx.domestic, country: ctx.country, departureTime: departure }), api: true };
  } catch (e) {
    console.warn('[plan] 이동 구간 실패, 추정값으로', String(e));
    return { leg: roughLeg(from.location, to.location, ctx.byCar), api: false };
  }
}

/**
 * AI가 고른 날들을 마무리합니다: AI 순서대로 이어지는 구간을 한꺼번에 받고(4), 시간표를 맞추고(5),
 * 국내에서 영업시간을 아직 확인 안 한 곳만 TourAPI로 찾아(6) 화면 모양(PlanDay)으로 만듭니다. 생성·수정이 같이 씀.
 */
export async function finishDays(c: TripConditions, drafted: NormalizedDraft['days']) {
  const city = cityInfo(c.destination!.city);
  const byCar = c.localTransport === 'rental_car' || c.localTransport === 'taxi';
  const legs = new Map<string, RouteLeg>();
  let routeCalls = 0;
  await Promise.all(
    drafted.flatMap((d) =>
      d.items.slice(1).map(async (it, i) => {
        const prev = d.items[i];
        const ctx: LegCtx = { domestic: c.destination!.isDomestic, country: city?.country, timeZone: city?.timeZone, byCar, date: d.frame.date };
        const { leg, api } = await legBetween(prev.candidate, it.candidate, prev.start + prev.minutes, ctx);
        if (api) routeCalls++;
        legs.set(legKey(prev.candidate, it.candidate), leg);
      }),
    ),
  );

  let droppedOvertime = 0;
  const scheduled = drafted.map((d) => {
    const s = schedulePlanDay(d.frame, d.items, legs, { byCar });
    droppedOvertime += s.dropped;
    return { frame: d.frame, items: s.items };
  });

  let tourCalls = 0;
  if (c.destination!.isDomestic && isTourApiConfigured()) {
    const need = new Map<string, DraftItem['candidate']>();
    for (const d of scheduled) for (const it of d.items) if (!it.candidate.place.openingHours && !it.candidate.hoursChecked) need.set(it.candidate.id, it.candidate);
    await Promise.all(
      [...need.values()].slice(0, 30).map(async (cand) => {
        try {
          tourCalls += 2;
          const { hours } = await lookupDomesticHours(cand.place);
          if (hours) cand.place = { ...cand.place, openingHours: hours };
          cand.hoursChecked = true;
        } catch (e) {
          console.warn('[plan] 영업시간 조회 실패', cand.place.name, String(e));
        }
      }),
    );
  }

  const carLabel = c.localTransport === 'rental_car' ? '렌터카' : undefined;
  const days: PlanDay[] = scheduled.map(({ frame, items }) => ({
    ...frame,
    items: items.map((it) => {
      const weekday = new Date(`${frame.date}T00:00:00Z`).getUTCDay() as Weekday;
      return {
        candidateId: it.candidate.id,
        place: it.candidate.place,
        start: toTime(it.start),
        end: toTime(it.end),
        minutes: it.minutes,
        why: it.why,
        youtube: it.candidate.youtube ? { ...it.candidate.youtube, url: youtubeUrl(it.candidate.youtube) } : null,
        mustVisit: it.candidate.mustVisit,
        hours: checkOpen(it.candidate.place.openingHours, weekday, it.start, it.end),
        hoursChecked: it.candidate.hoursChecked || Boolean(it.candidate.place.openingHours),
        legToNext: it.legToNext ? toPlanLeg(it.legToNext, carLabel) : null,
      };
    }),
  }));
  return { days, droppedOvertime, tourCalls, routeCalls };
}

// ── 생성 ──────────────────────────────────────────────────

export type PlanResult = { plan: TripPlan; reply: string; usage: AiUsage };

export class PlanInputError extends Error {}

export async function generatePlan(
  c: TripConditions,
  skeleton: TripSkeleton,
  opts: { ai?: ChatAi; timeoutMs?: number; /** 사용자가 넣은 영상 속 장소(user-video.ts) */ extra?: RawCandidate[] } = {},
): Promise<PlanResult> {
  if (!c.destination) throw new PlanInputError('destination');
  if (!skeleton.days.some((d) => d.kind !== 'travel')) throw new PlanInputError('no_days');
  const t0 = Date.now();

  // 1. 후보
  const pool = await collectCandidates(c, skeleton, opts.extra ?? []);
  const tCand = Date.now();
  if (!pool.candidates.length) throw new PlanInputError('no_candidates');

  // 2. AI가 번호로 고름
  const { system, user } = buildPlanPrompt(c, skeleton, pool.candidates);
  const { data, usage } = await aiJson<PlanDraft>(
    { structured: true, name: 'trip_plan', system, user, schema: PLAN_SCHEMA, maxTokens: 8000, timeoutMs: opts.timeoutMs ?? 75_000 },
    opts.ai ?? planAi(),
  );
  const tAi = Date.now();

  // 3. 코드가 맞춤(목록에 없는 번호는 여기서 버려짐)
  const draft = normalizePlan(data, skeleton, pool.candidates, c);

  // 4~6. 이동 구간 → 시간표 → 영업시간
  const done = await finishDays(c, draft.days);
  const tRoutes = Date.now();
  const days = done.days;

  const plan: TripPlan = {
    days,
    lodging: skeleton.lodging,
    missingMustVisit: draft.missingMustVisit,
    stats: {
      candidates: pool.candidates.length,
      youtubeCandidates: pool.candidates.filter((x) => x.youtube).length,
      droppedUnknown: draft.droppedUnknown,
      droppedDuplicate: draft.droppedDuplicate,
      droppedOvertime: done.droppedOvertime,
      calls: { ...pool.calls, tourApi: done.tourCalls, routes: done.routeCalls },
      ms: { candidates: tCand - t0, ai: tAi - tCand, routes: tRoutes - tAi, total: Date.now() - t0 },
    },
  };
  const reply = typeof data?.reply === 'string' && data.reply.trim() ? data.reply.trim() : '확인된 장소로 일정을 짰어요.';
  return { plan, reply, usage };
}
