import 'server-only';
import { planAi, type ChatAi } from './ai';
import { collectRevisionCandidates, findAnchors } from './candidates';
import type { TripConditions } from './conditions';
import { aiJson, type AiUsage } from './llm';
import {
  changedPlanDays,
  itemToCandidate,
  mergeRevisedDays,
  normalizePlan,
  placeKey,
  planDayLine,
  revisionOutcome,
  type PlanCandidate,
  type PlanDraft,
  type RawCandidate,
  type ReviseScope,
  type TripPlan,
} from './plan';
import { tripBooking } from '@/lib/booking/links';
import { estimateBudget } from './budget';
import { budgetRates, buildPlanPrompt, finishDays, PLAN_SCHEMA, PlanInputError, type LegCache } from './plan-ai';
import { checkAndFix } from './plan-check';
import { validatePlan } from './validate';
import { tidyArea, type SkeletonDay, type TripSkeleton } from './skeleton';

/**
 * 일정 부분 수정 (PRD "대화로 수정": 해당 부분만 다시 짜고 나머지는 그대로). AI 2번 호출(토큰 추정 문서의 "하루 수정 1번"과 같음).
 * 1. 범위 정하기(짧은 호출): 질문인지(answer), 날짜·인원처럼 조건을 바꾸는 말인지(conditions), 고칠 날과 그날 지역·검색어(edit)
 * 2. 고칠 날만 다시 짜기: 지금 일정 장소 + 유튜브 DB + 고칠 날 지역·검색어 검색으로 모은 후보에서 번호로 고름(지어낸 장소 0 규칙 그대로)
 * 나머지 날은 손대지 않고, 고친 날만 이동 구간·시간표·영업시간을 다시 계산합니다.
 * 여러 날을 한 번에 고치는 요청은 opts.confirmDays 이상이면 실행하지 않고 confirm으로 범위만 돌려줍니다.
 * 사용자가 확인하면 화면이 그 범위(opts.scope)를 그대로 보내서 범위 호출 없이 바로 다시 짭니다.
 * 게이지 차감(쓴 원가만큼)은 API가 usage·stats.calls로 계산합니다(`@/lib/billing/gauge`).
 */

const str = { type: 'string' };
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

export const SCOPE_SCHEMA = obj({
  action: { type: 'string', enum: ['edit', 'answer', 'conditions'] },
  days: { type: 'array', items: obj({ day: { type: 'integer' }, areas: { type: 'array', items: str }, theme: str }) },
  searches: { type: 'array', items: str },
  reply: str,
});

type ScopeDraft = { action: 'edit' | 'answer' | 'conditions'; days: Array<{ day: number; areas: string[]; theme: string }>; searches: string[]; reply: string };

const SCOPE_RULES = `너는 여행 계획 서비스의 "일정 수정" 단계야. 지금 일정과 사용자의 말을 보고, 어떻게 처리할지 JSON으로 정해.
- action
  - edit: 일정을 바꾸는 요청(장소 빼기·넣기·바꾸기, 특정 날·시간대 변경, "전부 맛집 위주로" 같은 여러 날 변경).
  - answer: 일정에 대한 질문이나 감상처럼 바꿀 게 없는 말. reply로 지금 일정 기준으로 답해(모르는 사실은 모른다고).
  - conditions: 날짜·기간·인원·숙소·항공·현지 이동 수단을 바꾸는 말. reply로 위 조건 요약 바를 눌러 바꿔 달라고 말해.
- days(edit일 때만): 다시 짤 날만, 가능한 적게. "둘째 날 저녁"이면 그날 하나. 이동만 하는 날은 넣지 마.
  날을 정하지 않은 요청(예: "하루는 근교 다녀오고 싶어")이면 쓸 수 있는 시간이 긴 날을 골라(도착일·떠나는 날처럼 짧은 날 말고).
  areas는 그날 돌 지역(동네) 1~3곳(한국어 표기, 영어·로마자 금지). 지역을 바꾸라는 말이 없으면 지금 지역 그대로 적어. theme은 15자 안팎.
- searches(edit일 때만): 새 장소를 찾아야 할 때 지도 검색어 0~2개(예: "광안리 횟집", "시부야 라멘"). 지금 일정 안에서 빼거나 순서만 바꾸면 [].
- 아래에 "사용자가 넣은 영상 속 장소"가 있으면 사용자가 영상 링크를 넣은 거야. 따로 말이 없어도 그 장소들을 일정에 넣어 달라는 뜻으로 보고 edit으로 해.
  주소를 보고 그 장소들과 가까운 지역을 도는 날을 골라(장소가 여러 동네면 날을 나눠도 됨). areas에 그 장소들의 동네를 넣고, searches는 [].
- reply: edit이면 "바꿔 볼게요" 정도로 짧게(실제 결과 문장은 다음 단계에서 씀). 해요체, 짧고 다정하게, 느낌표 아껴서.`;

export type ReviseAction = 'edit' | 'answer' | 'conditions' | 'confirm';

export type ReviseResult = {
  action: ReviseAction;
  plan: TripPlan;
  skeleton: TripSkeleton;
  reply: string;
  /** 바뀐 날(answer·conditions·confirm이면 []) */
  changed: number[];
  /** confirm일 때 확인받을 범위(edit이면 실제로 쓴 범위) */
  scope?: ReviseScope;
  usage: AiUsage[];
};

export async function revisePlan(
  c: TripConditions,
  skeleton: TripSkeleton,
  plan: TripPlan,
  message: string,
  opts: {
    ai?: ChatAi;
    timeoutMs?: number;
    scope?: ReviseScope;
    confirmDays?: number;
    /** 사용자가 이번 말에 넣은 영상 속 장소(user-video.ts). 고칠 날 후보 맨 앞에 넣음 */
    video?: RawCandidate[];
  } = {},
): Promise<ReviseResult> {
  if (!c.destination) throw new PlanInputError('destination');
  const ai = opts.ai ?? planAi();
  const t0 = Date.now();

  // 1. 범위(확인받은 범위가 오면 AI 호출 없이 그대로)
  const editable = new Map(skeleton.days.filter((d) => d.kind !== 'travel').map((d) => [d.day, d]));
  const usage: AiUsage[] = [];
  let scope: ReviseScope;
  if (opts.scope) {
    scope = opts.scope;
  } else {
    const hours = new Map(skeleton.days.map((d) => [d.day, d.start && d.end ? ` (쓸 수 있는 시간 ${d.start}~${d.end})` : '']));
    const videoLines = (opts.video ?? []).slice(0, 20).map((v) => `- ${v.place.name}(${v.place.category}) ${(v.place.address ?? '').split(/\s+/).slice(0, 3).join(' ')}`);
    const scopeUser = [
      '지금 일정',
      ...plan.days.map((d) => planDayLine(d) + (hours.get(d.day) ?? '')),
      ...(videoLines.length ? ['', '사용자가 넣은 영상 속 장소(이번 여행지에서 찾은 곳)', ...videoLines] : []),
      '',
      `사용자의 말: ${message}`,
    ].join('\n');
    const res = await aiJson<ScopeDraft>({ structured: true, name: 'plan_edit_scope', system: SCOPE_RULES, user: scopeUser, schema: SCOPE_SCHEMA, maxTokens: 1500, timeoutMs: 20_000 }, ai);
    usage.push(res.usage);
    const action: ReviseAction = res.data.action === 'edit' || res.data.action === 'conditions' ? res.data.action : 'answer';
    const scopeReply = typeof res.data.reply === 'string' && res.data.reply.trim() ? res.data.reply.trim() : '';
    const days = (Array.isArray(res.data.days) ? res.data.days : []).filter((d) => editable.has(Number(d?.day)));
    if (action !== 'edit' || !days.length) {
      const reply = scopeReply || (action === 'conditions' ? '날짜나 인원은 위 조건 요약 바를 눌러 바꿔 주세요.' : '지금 일정은 그대로 둘게요.');
      return { action: action === 'edit' ? 'answer' : action, plan, skeleton, reply, changed: [], usage };
    }
    scope = { days: days.map((d) => ({ day: Number(d.day), areas: Array.isArray(d.areas) ? d.areas : [], theme: typeof d.theme === 'string' ? d.theme : '' })), searches: Array.isArray(res.data.searches) ? res.data.searches : [] };
    if (opts.confirmDays && scope.days.length >= opts.confirmDays) {
      return { action: 'confirm', plan, skeleton, reply: scopeReply, changed: [], scope, usage };
    }
  }
  const targets = scope.days.filter((d) => editable.has(d.day));
  if (!targets.length) return { action: 'answer', plan, skeleton, reply: '고칠 날을 찾지 못했어요. 며칠째 무엇을 바꿀지 알려 주세요.', changed: [], usage };

  // 뼈대: 고칠 날의 지역·성격만 바꿈(날짜·시간 틀은 그대로)
  const targetDays = new Set(targets.map((t) => Number(t.day)));
  const nextSkeleton: TripSkeleton = {
    ...skeleton,
    days: skeleton.days.map((d): SkeletonDay => {
      const t = targets.find((x) => Number(x.day) === d.day);
      if (!t) return d;
      const areas = (Array.isArray(t.areas) ? t.areas : []).filter((a): a is string => typeof a === 'string' && Boolean(a.trim())).map(tidyArea).slice(0, 3);
      return { ...d, areas: areas.length ? areas : d.areas, theme: typeof t.theme === 'string' && t.theme.trim() ? t.theme.trim().slice(0, 60) : d.theme };
    }),
  };

  // 2. 후보: 고칠 날의 지금 장소 + 새로 찾은 곳. 고정된 날의 장소는 빼서 두 번 들어가지 않게
  const fixedKeys = new Set(plan.days.filter((d) => !targetDays.has(d.day)).flatMap((d) => d.items.map((i) => placeKey(i.place))));
  const keep = plan.days.filter((d) => targetDays.has(d.day)).flatMap((d) => d.items.map(itemToCandidate));
  const areas = [...new Set(nextSkeleton.days.filter((d) => targetDays.has(d.day)).flatMap((d) => d.areas))];
  const knownAreas = skeleton.days.flatMap((d) => d.areas);
  const placedMustVisit = plan.days.flatMap((d) => d.items.map((i) => i.mustVisit).filter((m): m is string => Boolean(m)));
  const pool = await collectRevisionCandidates(c, { areas, queries: scope.searches, keep: [...(opts.video ?? []), ...keep], knownAreas, placedMustVisit, planPoints: plan.days.flatMap((d) => d.items.map((i) => i.place.location)) });
  const candidates: PlanCandidate[] = pool.candidates.filter((x) => !fixedKeys.has(placeKey(x.place)));
  if (!candidates.length) throw new PlanInputError('no_candidates');
  const tCand = Date.now();

  // 3. 고칠 날만 다시 짬
  const idByKey = new Map(candidates.map((x) => [placeKey(x.place), x.id]));
  const sub: TripSkeleton = { ...nextSkeleton, days: nextSkeleton.days.filter((d) => targetDays.has(d.day)) };
  const fixedMust = new Set(plan.days.filter((d) => !targetDays.has(d.day)).flatMap((d) => d.items.map((i) => i.mustVisit).filter((m): m is string => Boolean(m))));
  // 공항·역·숙소: 숙소 지역이 그대로면 처음 찾은 걸 씀. 예전 일정(없음)이나 숙소 지역이 바뀌면 다시 찾음
  const lodgingName = nextSkeleton.lodging?.area?.trim() ? `숙소(${nextSkeleton.lodging.area.trim()})` : null;
  const found = plan.anchors && (plan.anchors.lodging?.name ?? null) === lodgingName
    ? { anchors: plan.anchors, calls: { kakao: 0, google: 0 } }
    : await findAnchors(c, nextSkeleton, pool.areaCenters).catch((e) => {
        console.warn('[plan-revise] 공항·역·숙소 찾기 실패, 구간 없이', String(e));
        return { anchors: null, calls: { kakao: 0, google: 0 } };
      });
  const anchors = found.anchors;
  const { system, user } = buildPlanPrompt(c, sub, candidates, {
    message,
    current: plan.days.filter((d) => targetDays.has(d.day)).map((d) => planDayLine(d, (it) => idByKey.get(placeKey(it.place)))),
    fixed: plan.days.filter((d) => !targetDays.has(d.day)).map((d) => planDayLine(d)),
  }, anchors);
  const gen = await aiJson<PlanDraft>({ structured: true, name: 'trip_plan', system, user, schema: PLAN_SCHEMA, maxTokens: 6000, timeoutMs: opts.timeoutMs ?? 60_000 }, ai);
  const tAi = Date.now();
  const draft = normalizePlan(gen.data, sub, candidates, { mustVisit: c.mustVisit.filter((m) => !fixedMust.has(m)) });
  const cache: LegCache = new Map();
  const finished = await finishDays(c, draft.days, cache, anchors);
  // 고친 날도 검증 → 실패하면 그날만 한 번 다시 짬(3.5). 다시 짠 원가도 이번 수정 원가에 들어감
  const fixedLines = plan.days.filter((d) => !targetDays.has(d.day)).map((d) => planDayLine(d));
  // 이번 요청으로 새로 들어온 곳은 검증이 이동 문제로 빼지 않게(다른 곳을 뺌)
  const before = new Set(plan.days.flatMap((d) => d.items.map((i) => placeKey(i.place))));
  const pinned = finished.days.flatMap((d) => d.items.map((i) => placeKey(i.place))).filter((k) => !before.has(k));
  const checked = await checkAndFix({ c, skeleton: sub, candidates, days: finished.days, ai, cache, fixedLines, placedMustVisit: [...fixedMust], pinned, anchors, timeoutMs: 40_000 });
  const done = { ...finished, days: checked.days, droppedOvertime: finished.droppedOvertime + checked.droppedOvertime, tourCalls: finished.tourCalls + checked.tourCalls, routeCalls: finished.routeCalls + checked.routeCalls };
  const allUsage = [...usage, gen.usage, ...(checked.usage ? [checked.usage] : [])];

  // 고친 날이 비어 버리면(시간 안에 못 넣음 등) 실패로 보고 지금 일정을 그대로 둠(게이지도 안 줄어듦)
  const emptied = done.days.filter((d) => d.kind !== 'travel' && !d.items.length).map((d) => d.day);
  if (emptied.length) {
    return { action: 'answer', plan, skeleton, reply: `${emptied.join('·')}일차를 알맞게 채우지 못해서 일정은 그대로 두었어요. 다른 날이나 다른 곳으로 말씀해 주세요.`, changed: [], usage: allUsage };
  }
  const merged = mergeRevisedDays(plan, done.days, c.mustVisit);
  const next: TripPlan = {
    ...merged,
    anchors: anchors ?? merged.anchors,
    // 남은 문제는 전체 일정 기준으로 다시 셈(고정된 날 포함)
    checks: { ...checked.checks, issues: validatePlan(merged.days, c) },
    // 예산 탭에서 넣은 실제 가격(4.4)은 그대로 이어 감
    budget: estimateBudget(c, merged.days, nextSkeleton.lodging, { rates: await budgetRates(c), override: plan.budget?.override }),
    booking: tripBooking(c, nextSkeleton.lodging?.area ?? null),
    stats: {
      candidates: candidates.length,
      youtubeCandidates: candidates.filter((x) => x.youtube).length,
      droppedUnknown: draft.droppedUnknown,
      droppedDuplicate: draft.droppedDuplicate,
      droppedOvertime: done.droppedOvertime,
      calls: { ...pool.calls, kakao: pool.calls.kakao + found.calls.kakao, google: pool.calls.google + found.calls.google, tourApi: done.tourCalls, routes: done.routeCalls },
      ms: { candidates: tCand - t0, ai: tAi - tCand, routes: Date.now() - tAi - checked.ms, check: checked.ms, total: Date.now() - t0 },
    },
  };
  const aiReply = typeof gen.data?.reply === 'string' && gen.data.reply.trim() ? gen.data.reply.trim() : `${[...targetDays].sort().join(', ')}일차를 고쳤어요.`;
  // AI 답은 검증 전 초안 기준 → 검증이 뺀 곳을 밝히고, 바뀐 날이 없으면 답(answer)으로(게이지도 안 줄어듦)
  const changed = changedPlanDays(plan, next);
  const draftDays = draft.days.map((d) => ({ items: d.items.map((i) => ({ place: i.candidate.place })) }));
  const outcome = revisionOutcome({ aiReply, draft: draftDays, result: done.days, changed });
  if (outcome.action === 'answer') return { action: 'answer', plan, skeleton, reply: outcome.reply, changed: [], usage: allUsage };
  return { action: 'edit', plan: next, skeleton: nextSkeleton, reply: outcome.reply, changed, scope, usage: allUsage };
}
