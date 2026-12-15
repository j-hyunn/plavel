'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Gauge as GaugeIcon } from 'lucide-react';
import { AiMessage, Button, ChatInput, ChipQuestion, ConditionBar, Confirmation, EditRequestBar, PlanCard, Reasoning, TripLayout, UserMessage, toast, type MapKeys } from '@/components';
import { conditionLabels, emptyConditions, formatWon, summarize, type DefaultField, type TripConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, ConversationState, GroupId, Question } from '@/lib/agent/questions';
import type {
  ConditionsRequest, ConditionsResponse, Gauge, VideoSummary, PlanRequest, PlanResponse, PlanReviseRequest, PlanReviseResponse, ReviseScope, SkeletonRequest, SkeletonResponse, TripPlan, TripSkeleton,
} from '@/lib/types';
import { crossedWarning, gaugePercent, gaugeRemaining } from '@/lib/billing/gauge';
import { needsFullReplan } from '@/lib/agent/plan';
import { MAX_USER_VIDEOS, withoutYoutubeLinks, youtubeIdsIn } from '@/lib/agent/youtube-link';
import { PlanMap, TripResult, useTripView } from './TripResult';
import { editQuestion, questionStep, type EditField } from '@/lib/agent/questions';

/** 일정을 짜는 동안 "일정을 짜고 있어요" 아래에 보이는 것: 정리한 조건(요약·기본값)과 지금까지 끝난 단계 */
type Progress = { summary: string; defaultsNote: string | null; skeleton: TripSkeleton | null; videos: number };

type Message =
  | { role: 'user'; text: string }
  | {
      role: 'ai';
      text: string;
      question?: Question | null;
      step?: string;
      thought?: Thought;
      retry?: boolean;
      edit?: boolean;
      plan?: TripPlan;
      changed?: number[];
      /** 여러 날을 한 번에 고치기 전 확인(게이지를 대략 얼마나 쓰는지) */
      confirm?: PendingEdit;
    };

/** 확인을 기다리는 여러 날 수정. 진행하면 scope를 그대로 보내 범위를 다시 정하지 않음 */
type PendingEdit = { conditions: TripConditions; message: string; scope: ReviseScope; state: 'pending' | 'accepted' | 'rejected' };

/** AI 답 위 "N초 동안 생각했어요" 줄: 걸린 시간과, 이번 답으로 새로 정리된 조건 */
type Thought = { seconds: number; notes: string[] };

const EXAMPLES = ['이번 주말에 전주 가고 싶어', '2월에 친구 셋이랑 도쿄 2박 3일, 1인 70만 원', '5살 아이랑 제주 3박 4일'];

const ERRORS: Record<string, string> = {
  login_required: '로그인이 풀렸어요. 다시 로그인해 주세요.',
  ai_not_configured: '지금은 글로 답할 수 없어요. 칩으로 골라 주세요.',
  ai_failed: '말을 이해하지 못했어요. 잠시 뒤 다시 보내 주세요.',
};

const PLAN_ERRORS: Record<string, string> = {
  login_required: ERRORS.login_required,
  missing_conditions: '목적지와 날짜가 있어야 짤 수 있어요.',
  ai_not_configured: '지금은 일정을 만들 수 없어요.',
  ai_failed: '날짜별 지역을 묶지 못했어요.',
};

const SCHEDULE_ERRORS: Record<string, string> = {
  ...PLAN_ERRORS,
  no_candidates: '이 도시에서 확인된 장소를 찾지 못했어요.',
  ai_failed: '장소를 골라 시간표를 짜지 못했어요.',
};

/**
 * 새 여행 대화 화면. 대화 상태는 여기서 들고 있다가 매번 /api/agent/conditions에 보냅니다.
 * 조건이 다 모이면 따로 확인받지 않고 바로 일정을 짭니다. 일정이 다 나올 때까지 "일정을 짜고 있어요" 한 줄이 돌고,
 * 그 아래에 정리한 조건·기본값과 끝난 단계(날짜별 지역 묶기 등)를 보여 줍니다. 끝나면 일정을 바로 보여 줍니다.
 * 짠 뒤에 조건을 고치는 말을 하면 조건을 고치고 다시 짭니다.
 */
export function PlanChat({ aiReady, mapKeys }: { aiReady: boolean; mapKeys: MapKeys }) {
  const [state, setState] = useState<ConversationState>({ conditions: emptyConditions(), asked: [], defaults: [], ready: false });
  const [messages, setMessages] = useState<Message[]>([]);
  const [picked, setPicked] = useState<ChipAnswers>({});
  const [busy, setBusy] = useState<false | 'chat' | 'plan' | 'revise' | 'video'>(false);
  // 일정 전에 붙여 넣은 유튜브 영상(일정 짤 때 영상 속 장소를 먼저 넣음)
  const [videoIds, setVideoIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  // 지금 보이는 일정과 그때의 조건·뼈대(수정 요청 때 그대로 보냄), 여행 ID와 수정 게이지(원, 화면엔 %만).
  // changed: 마지막 수정으로 바뀐 날, version: 새 일정마다 1씩 늘려 결과 칸을 처음 상태(바뀐 날 먼저)로 다시 그림
  const [trip, setTrip] = useState<{ conditions: TripConditions; skeleton: TripSkeleton; plan: TripPlan; tripId: string | null; gauge: Gauge | null; changed: number[]; version: number } | null>(null);
  // 날짜 탭·일정 카드·지도 핀이 함께 보는 날과 장소
  const view = useTripView(trip);
  // 결과 화면(지도·일정·예산·예약)이 열렸는지. 대화 속 일정 카드를 누르면 엶
  const [resultOpen, setResultOpen] = useState(false);
  // 답을 기다린 시간(초). 기다리는 동안 1초마다 늘어남
  const [elapsed, setElapsed] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  // 조건 정리 → 일정 짜기로 넘어가도 시간은 이어서 셈
  const waiting = Boolean(busy);
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed((Date.now() - started) / 1000), 1000);
    return () => clearInterval(id);
  }, [waiting]);

  // 중괄호 필수: 최신 브라우저의 scrollIntoView는 Promise를 돌려줘서, 그대로 반환하면 React가 정리 함수로 오해함
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const last = messages.at(-1);
  const openQuestion = last?.role === 'ai' ? last.question ?? null : null;

  async function send(payload: { message?: string; answers?: ChipAnswers }, shown: string) {
    setMessages((m) => [...m, { role: 'user', text: shown }]);
    const started = performance.now();
    // 유튜브 링크: 일정이 있으면 조건 이해를 건너뛰고 바로 영상 반영 수정, 없으면 기억해 뒀다가 일정 짤 때 넣음
    const links = payload.message ? youtubeIdsIn(payload.message) : [];
    if (links.length && trip && payload.message) {
      await revisePlanCall(trip.conditions, payload.message, [], started, undefined, true);
      return;
    }
    const videos = links.length ? [...new Set([...videoIds, ...links])].slice(-MAX_USER_VIDEOS) : videoIds;
    if (links.length) setVideoIds(videos);
    if (payload.message && links.length) payload = { ...payload, message: withoutYoutubeLinks(payload.message) };
    setBusy('chat');
    let planning = false;
    try {
      const res = await fetch('/api/agent/conditions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conditions: state.conditions, asked: state.asked, lastQuestion: openQuestion?.text ?? null, ...payload } satisfies ConditionsRequest),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(ERRORS[data.error as string] ?? '잠시 문제가 생겼어요. 다시 시도해 주세요.');
        setMessages((m) => m.slice(0, -1));
        return;
      }
      const { state: next, reply, question } = data as ConditionsResponse;
      setState(next);
      setPicked({});
      const notes = changedNotes(state, next);
      // 일정이 있는데 글로 말했고 날짜·인원·숙소 같은 틀이 그대로면 처음부터 다시 짜지 않고 고칠 날만 고침
      // (관심사·꼭 갈 곳·메모가 바뀌었거나 조건과 상관없는 말이어도 수정 API가 고칠지·답만 할지 정함)
      if (next.ready && trip && payload.message && !needsFullReplan(trip.conditions, next.conditions)) {
        planning = await revisePlanCall(next.conditions, payload.message, notes, started);
        return;
      }
      // 조건이 다 모였으면 "○○로 정리했어요"라고 다시 묻지 않고 바로 짬
      // 이미 짠 뒤에 조건과 상관없는 말을 했으면 다시 짜지 않고 답만
      const same = state.ready && JSON.stringify(state.conditions) === JSON.stringify(next.conditions);
      if (next.ready && !same) {
        planning = await planTrip(next, notes, started, videos);
        return;
      }
      setMessages((m) => [...m, { role: 'ai', text: reply, question, step: question ? questionStep(next) : undefined, thought: { seconds: (performance.now() - started) / 1000, notes } }]);
    } catch {
      toast('연결이 끊겼어요. 다시 시도해 주세요.');
      setMessages((m) => m.slice(0, -1));
    } finally {
      if (!planning) setBusy(false);
    }
  }

  /**
   * 일정 짜기. 일정이 다 나올 때까지 끝내지 않습니다(true를 돌려주면 아직 짜는 중).
   * 날짜별 지역 뼈대(3.3) → 확인된 장소로 일정 생성(3.4). 결과가 오면 답으로 보여 주고 끝냅니다.
   * 실패하면 "다시 짜기" 버튼이 있는 답을 남기고 끝냅니다.
   */
  async function planTrip(s: ConversationState, notes: string[] = [], started = performance.now(), videos = videoIds): Promise<boolean> {
    setBusy('plan');
    const base = { summary: summarize(s.conditions), defaultsNote: defaultsNote(s.conditions, s.defaults), videos: videos.length };
    setProgress({ ...base, skeleton: null });
    const fail = (text: string) => {
      setProgress(null);
      setBusy(false);
      setMessages((m) => [...m, { role: 'ai', text, thought: { seconds: (performance.now() - started) / 1000, notes }, retry: true }]);
      return false;
    };
    try {
      const res = await fetch('/api/agent/skeleton', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conditions: s.conditions } satisfies SkeletonRequest),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return fail(`${PLAN_ERRORS[data.error as string] ?? '잠시 문제가 생겼어요.'} 잠시 뒤 다시 짜 볼게요.`);
      const { skeleton } = data as SkeletonResponse;
      setProgress({ ...base, skeleton });

      const planRes = await fetch('/api/agent/plan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conditions: s.conditions, skeleton, videos } satisfies PlanRequest),
      });
      const planData = await planRes.json().catch(() => ({}));
      if (!planRes.ok) return fail(`${SCHEDULE_ERRORS[planData.error as string] ?? '잠시 문제가 생겼어요.'} 잠시 뒤 다시 짜 볼게요.`);
      const { plan, reply, tripId, gauge, video } = planData as PlanResponse;
      setTrip((t) => ({ conditions: s.conditions, skeleton, plan, tripId, gauge, changed: [], version: (t?.version ?? 0) + 1 }));
      setProgress(null);
      setBusy(false);
      const videoNote = video ? [videoNoteText(video, s.conditions.destination?.city ?? '여행지')] : [];
      setMessages((m) => [...m, { role: 'ai', text: reply, plan, thought: { seconds: (performance.now() - started) / 1000, notes: [...notes, ...videoNote] } }]);
      return false;
    } catch {
      return fail('연결이 끊겨 일정을 짜지 못했어요.');
    }
  }

  /**
   * 일정 일부 고치기. 고칠 날만 다시 짜고 나머지 날은 그대로 둡니다. 질문이면 답만, 날짜·인원을 바꾸는 말이면 요약 바로 안내.
   * 여러 날을 한 번에 고치는 말이면 먼저 게이지를 대략 얼마나 쓰는지 확인 카드로 묻습니다(scope를 붙여 다시 부르면 바로 고침).
   * 실제로 바뀌면 쓴 원가만큼 수정 게이지가 줄고, 20% 아래로 내려가면 알립니다. 아직 0이어도 막지 않음(결제 6.x).
   * 실패하면 지금 일정을 그대로 두고 알려 줍니다(true를 돌려주면 아직 고치는 중).
   */
  async function revisePlanCall(conditions: TripConditions, message: string, notes: string[], started: number, scope?: ReviseScope, hasVideo = false): Promise<boolean> {
    if (!trip) return false;
    setBusy(hasVideo ? 'video' : 'revise');
    const done = (m: Message) => {
      setBusy(false);
      setMessages((ms) => [...ms, m]);
      return false;
    };
    const thought = () => ({ seconds: (performance.now() - started) / 1000, notes });
    try {
      const res = await fetch('/api/agent/plan/revise', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conditions, skeleton: trip.skeleton, plan: trip.plan, message, tripId: trip.tripId, scope } satisfies PlanReviseRequest),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return done({ role: 'ai', text: `${SCHEDULE_ERRORS[data.error as string] ?? '잠시 문제가 생겼어요.'} 일정은 그대로 두었어요. 다시 말씀해 주세요.`, thought: thought() });
      const r = data as PlanReviseResponse;
      if (r.action === 'confirm' && r.scope) {
        return done({ role: 'ai', text: r.reply, thought: thought(), confirm: { conditions, message, scope: r.scope, state: 'pending' } });
      }
      if (r.action !== 'edit' || !r.changed.length) return done({ role: 'ai', text: r.reply, thought: thought() });
      const before = trip.gauge;
      const gauge = r.gauge ?? before;
      setTrip({ conditions, skeleton: r.skeleton, plan: r.plan, tripId: trip.tripId, gauge, changed: r.changed, version: trip.version + 1 });
      if (before && gauge) {
        if (gaugeRemaining(gauge) <= 0 && gaugeRemaining(before) > 0) toast('수정 게이지를 다 썼어요.');
        else if (crossedWarning(before, gauge)) toast(`수정 게이지가 ${gaugePercent(gaugeRemaining(gauge), gauge.limit)}% 남았어요.`);
      }
      const used = gauge && r.charged > 0 ? [`수정 게이지 ${gaugePercent(r.charged, gauge.limit)}% 사용`] : [];
      const videoNote = r.video ? [videoNoteText(r.video, conditions.destination?.city ?? '여행지')] : [];
      return done({ role: 'ai', text: r.reply, plan: r.plan, changed: r.changed, thought: { ...thought(), notes: [...notes, ...videoNote, ...used] } });
    } catch {
      return done({ role: 'ai', text: '연결이 끊겨 고치지 못했어요. 일정은 그대로 두었어요.', thought: thought() });
    }
  }

  /** 여러 날 수정 확인 카드에 답함. 진행하면 확인받은 범위 그대로 고침 */
  function answerEdit(index: number, accept: boolean) {
    const m = messages[index];
    if (busy || m?.role !== 'ai' || m.confirm?.state !== 'pending') return;
    const pending = m.confirm;
    setMessages((ms) => ms.map((x, i) => (i === index && x.role === 'ai' && x.confirm ? { ...x, confirm: { ...x.confirm, state: accept ? 'accepted' : 'rejected' } } : x)));
    if (accept) void revisePlanCall(pending.conditions, pending.message, [], performance.now(), pending.scope, youtubeIdsIn(pending.message).length > 0);
  }

  /** 요약 바의 항목을 누르면 그 조건을 칩으로 다시 묻습니다(API 호출 없음, 질문 횟수에도 안 셈). 연달아 누르면 앞 질문을 바꿔 끼움 */
  function askEdit(field: EditField) {
    if (busy) return;
    const q = editQuestion(field, state.conditions);
    setPicked({});
    setMessages((m) => {
      const msg: Message = { role: 'ai', text: q.text, question: q, edit: true };
      const prev = m.at(-1);
      return prev?.role === 'ai' && prev.edit ? [...m.slice(0, -1), msg] : [...m, msg];
    });
  }

  function sendText(text: string) {
    if (!aiReady) {
      toast(ERRORS.ai_not_configured);
      return;
    }
    void send({ message: text }, text);
  }

  function sendChips(q: Question) {
    const groups = visibleGroups(q, picked);
    const answers: ChipAnswers = {};
    const shown: string[] = [];
    for (const g of groups) {
      const values = picked[g.id];
      if (!values?.length) continue;
      answers[g.id] = values;
      shown.push(values.map((v) => g.options.find((o) => o.value === v)?.label ?? v).join(', '));
    }
    void send({ answers }, shown.join(' · '));
  }

  const labels = conditionLabels(state.conditions, state.defaults);
  // 최신 일정이 담긴 답의 위치(그 카드만 열 수 있음)
  const latestPlan = messages.reduce((at, m, i) => (m.role === 'ai' && m.plan ? i : at), -1);
  const title = labels.destination ? `${labels.destination} 여행` : '새 여행';

  const usage = trip?.gauge ? { remaining: gaugeRemaining(trip.gauge), total: trip.gauge.limit } : undefined;

  const chat = (
    <main className="flex h-full flex-col">
      {/* 조건 요약 바는 조건이 다 모인 뒤에만. 칩으로 묻는 동안엔 "미정"투성이라 숨김 */}
      {state.ready ? (
        <div className="px-4">
          <ConditionBar
            dates={labels.dates}
            people={labels.people}
            budget={labels.budget}
            flight={labels.move}
            flightTrip={labels.moveIsFlight || !state.conditions.destination}
            onEdit={askEdit}
          />
        </div>
      ) : null}

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-5 py-6">
        <AiMessage>
          <p>어디로, 언제, 누구와 떠나는지 편하게 말해 주세요. 빠진 것만 짧게 여쭤볼게요.</p>
        </AiMessage>

        {messages.map((m, i) =>
          m.role === 'user' ? (
            <UserMessage key={i}>{m.text}</UserMessage>
          ) : (
            <AiMessage key={i}>
              {m.thought ? (
                <Reasoning running={false} seconds={m.thought.seconds}>
                  {m.thought.notes.length ? (
                    <ul className="flex flex-col gap-1">
                      {m.thought.notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>새로 바뀐 조건은 없어요.</p>
                  )}
                </Reasoning>
              ) : null}
              {m.retry ? (
                <>
                  <p>{m.text}</p>
                  {m === last ? (
                    <Button size="sm" variant="outline" className="self-start" disabled={Boolean(busy)} onClick={() => void planTrip(state)}>
                      다시 짜기
                    </Button>
                  ) : null}
                </>
              ) : m.confirm ? (
                <Confirmation
                  state={m.confirm.state}
                  icon={<GaugeIcon />}
                  title={m.text}
                  description="하루씩 나눠 말하면 게이지를 덜 써요."
                  confirmLabel="진행"
                  denyLabel="그만두기"
                  acceptedText="진행했어요"
                  rejectedText="일정은 그대로 두었어요"
                  disabled={Boolean(busy) || m !== last}
                  onConfirm={() => answerEdit(i, true)}
                  onDeny={() => answerEdit(i, false)}
                />
              ) : m.plan ? (
                <>
                  <p>{m.text}</p>
                  {/* 일정은 결과 화면에. 카드를 누르면 열림(최신 일정만, 고치기 전 버전은 흐리게) */}
                  <PlanCard
                    title={`${labels.destination ?? '여행'} 일정`}
                    dates={planDates(m.plan)}
                    meta={planMeta(m.plan)}
                    badge={m.changed?.length ? `${m.changed.join('·')}일차 바뀜` : undefined}
                    stale={i !== latestPlan}
                    onClick={() => setResultOpen(true)}
                  />
                </>
              ) : m.question && m === last ? (
                <QuestionBlock question={m.question} step={m.step} picked={picked} onPick={setPicked} busy={Boolean(busy)} onSubmit={() => sendChips(m.question!)} />
              ) : (
                <p>{m.text}</p>
              )}
            </AiMessage>
          ),
        )}

        {busy ? (
          <AiMessage>
            {busy === 'plan' && progress ? (
              <Reasoning running seconds={elapsed} runningLabel="일정을 짜고 있어요">
                <ProgressDetail progress={progress} />
              </Reasoning>
            ) : busy === 'revise' ? (
              <Reasoning running seconds={elapsed} runningLabel="일정을 고치고 있어요" />
            ) : busy === 'video' ? (
              <Reasoning running seconds={elapsed} runningLabel="영상을 보고 일정을 고치고 있어요" />
            ) : (
              <Reasoning running seconds={elapsed} runningLabel="말씀을 정리하는 중" />
            )}
          </AiMessage>
        ) : null}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 px-4 pb-4">
        {messages.length === 0 ? (
          <div className="mb-3 flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <Button key={ex} variant="outline" size="sm" disabled={Boolean(busy) || !aiReady} onClick={() => sendText(ex)}>
                {ex}
              </Button>
            ))}
          </div>
        ) : null}
        <ChatInput
          busy={Boolean(busy)}
          onSend={sendText}
          usage={usage}
          placeholder={openQuestion?.placeholder ?? (aiReady ? '어디로, 언제, 누구와 떠나나요?' : '지금은 칩으로만 답할 수 있어요')}
        />
      </div>
    </main>
  );

  return (
    <TripLayout
      open={resultOpen}
      onOpenChange={setResultOpen}
      resultTitle={`${labels.destination ?? '여행'} 일정`}
      header={
        <>
          <Button asChild variant="ghost" size="icon" aria-label="홈으로">
            <Link href="/">
              <ArrowLeft />
            </Link>
          </Button>
          <h1 className="truncate text-title">{title}</h1>
        </>
      }
      chat={chat}
      result={trip && view ? <TripResult key={trip.version} plan={trip.plan} changed={trip.changed} view={view} /> : undefined}
      map={trip && view ? <PlanMap plan={trip.plan} view={view} keys={mapKeys} /> : undefined}
      editBar={
        trip ? (
          <EditRequestBar
            usage={usage}
            disabled={Boolean(busy)}
            onSend={(text) => {
              setResultOpen(false);
              sendText(text);
            }}
          />
        ) : undefined
      }
    />
  );
}

/** 일정 카드의 날짜 줄. 예: "12/19(토)–12/20(일) · 1박 2일" */
function planDates(plan: TripPlan): string {
  const md = (d: TripPlan['days'][number]) => `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))}(${d.weekday})`;
  const first = plan.days[0];
  const last = plan.days.at(-1);
  if (!first || !last) return '';
  const n = plan.days.length;
  return `${md(first)}${n > 1 ? `–${md(last)}` : ''} · ${n > 1 ? `${n - 1}박 ${n}일` : '당일'}`;
}

/** 일정 카드의 보조 줄. 예: "장소 9곳 · 1인 약 45만 원(추정)" */
function planMeta(plan: TripPlan): string {
  const places = plan.days.reduce((sum, d) => sum + d.items.length, 0);
  const budget = plan.budget?.totalKrw ? `1인 약 ${formatWon(plan.budget.totalKrw)}(추정)` : null;
  return [`장소 ${places}곳`, budget].filter(Boolean).join(' · ');
}

/** 이번 답으로 새로 채워지거나 바뀐 조건을 "날짜: 1/22(금)–1/24(일) · 2박 3일"처럼 */
function changedNotes(before: ConversationState, after: ConversationState): string[] {
  const a = conditionLabels(before.conditions, before.defaults);
  const b = conditionLabels(after.conditions, after.defaults);
  const fields = [
    ['destination', '여행지'],
    ['dates', '날짜'],
    ['people', '인원'],
    ['budget', '예산'],
    ['move', b.moveIsFlight ? '항공권' : '이동'],
  ] as const;
  return fields.filter(([k]) => b[k] && b[k] !== a[k]).map(([k, label]) => `${label}: ${b[k]!.replace(' (기본)', ' (기본값)')}`);
}

const MODE_TEXT = { flight: '비행기', ktx: 'KTX', express_bus: '고속버스', car: '자가용' } as const;

/** 사용자가 말하지 않아 기본값으로 채운 것. 확인 카드 대신 "생각했어요"를 펼치면 보임. 예: "예산 보통 · 숙소 호텔" */
function defaultsNote(c: TripConditions, defaults: DefaultField[]): string | null {
  const text: Record<DefaultField, string | null> = {
    travelers: c.travelers ? `인원 ${c.travelers}명` : null,
    budget: '예산 보통',
    walking: c.walking === 'low' ? '걷기 적게' : '걷기 보통',
    intercity: c.intercityMode ? MODE_TEXT[c.intercityMode] : null,
    origin: c.origin ? `${c.origin} 출발` : null,
    flight: '항공권 아직',
    interests: c.interests.length ? c.interests.join('·') : null,
    lodging: c.lodging?.style ? `숙소 ${c.lodging.style}` : null,
  };
  const parts = defaults.map((d) => text[d]).filter((x): x is string => Boolean(x));
  return parts.length ? parts.join(' · ') : null;
}

/** "일정을 짜고 있어요" 아래: 정리한 조건, 기본값, 끝난 단계와 지금 하는 단계. 날짜별 지역은 개수만(결과에서 자세히) */
/** 넣은 영상 결과 한 줄(생각 줄에 붙임) */
function videoNoteText(v: VideoSummary, city: string): string {
  if (!v.matched) return v.otherCity ? `영상은 ${v.otherCity} 영상 같아 ${city}에선 찾지 못했어요` : v.error ? '영상을 읽지 못했어요' : `영상 속 장소를 ${city}에서 찾지 못했어요`;
  return `영상 속 장소 ${v.extracted}곳 중 ${v.matched}곳을 찾아 ${v.used}곳을 넣었어요`;
}

function ProgressDetail({ progress: p }: { progress: Progress }) {
  const areas = p.skeleton ? new Set(p.skeleton.days.flatMap((d) => d.areas)).size : 0;
  return (
    <ul className="flex flex-col gap-1">
      <li>{p.summary}</li>
      {p.defaultsNote ? <li>말씀 안 하신 건 기본값으로: {p.defaultsNote}</li> : null}
      {p.skeleton ? (
        <>
          <li>날짜별로 돌 지역을 묶었어요 · {p.skeleton.days.length}일 · 지역 {areas}곳</li>
          {p.skeleton.unassigned.length ? <li>꼭 갈 곳 중 못 넣은 곳: {p.skeleton.unassigned.join(', ')}</li> : null}
          {p.videos ? <li>넣어 주신 영상 {p.videos}개 속 장소를 찾는 중</li> : null}
          <li>장소를 고르고 시간표를 짜는 중</li>
        </>
      ) : (
        <li>날짜별로 돌 지역을 묶는 중</li>
      )}
    </ul>
  );
}

function visibleGroups(q: Question, picked: ChipAnswers) {
  return q.groups.filter((g) => !g.showIf || picked[g.showIf.group]?.includes(g.showIf.value));
}

function QuestionBlock({
  question, step, picked, onPick, busy, onSubmit,
}: {
  question: Question;
  step?: string;
  picked: ChipAnswers;
  onPick: (p: ChipAnswers) => void;
  busy: boolean;
  onSubmit: () => void;
}) {
  const groups = visibleGroups(question, picked);
  const anyPicked = groups.some((g) => picked[g.id]?.length);
  return (
    <div className="flex flex-col gap-5">
      <p>
        {question.text}
        {step ? <span className="ml-2 text-caption text-fg-tertiary">{step}</span> : null}
      </p>
      {groups.map((g) => (
        <ChipQuestion
          key={g.id}
          question={g.label}
          multiple={g.multiple}
          options={g.options}
          value={picked[g.id] ?? []}
          onChange={(v) => onPick({ ...picked, [g.id as GroupId]: v })}
        />
      ))}
      {groups.length ? (
        <div className="flex items-center gap-3">
          <Button size="sm" disabled={busy || !anyPicked} onClick={onSubmit}>
            다음
          </Button>
          {question.placeholder ? <span className="text-caption text-fg-tertiary">아래에 직접 적어도 돼요</span> : null}
        </div>
      ) : null}
    </div>
  );
}
