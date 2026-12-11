'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AiMessage, Button, ChatInput, ChipQuestion, ConditionBar, Reasoning, UserMessage, toast } from '@/components';
import { conditionLabels, emptyConditions, summarize, type DefaultField, type TripConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, ConversationState, GroupId, Question } from '@/lib/agent/questions';
import type { ConditionsRequest, ConditionsResponse, SkeletonRequest, SkeletonResponse, TripSkeleton } from '@/lib/types';
import { editQuestion, questionStep, type EditField } from '@/lib/agent/questions';

/** 일정을 짜는 동안 "일정을 짜고 있어요" 아래에 보이는 것: 정리한 조건(요약·기본값)과 지금까지 끝난 단계 */
type Progress = { summary: string; defaultsNote: string | null; skeleton: TripSkeleton | null };

type Message =
  | { role: 'user'; text: string }
  | { role: 'ai'; text: string; question?: Question | null; step?: string; thought?: Thought; retry?: boolean; edit?: boolean };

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

/**
 * 새 여행 대화 화면. 대화 상태는 여기서 들고 있다가 매번 /api/agent/conditions에 보냅니다.
 * 조건이 다 모이면 따로 확인받지 않고 바로 일정을 짭니다. 일정이 다 나올 때까지 "일정을 짜고 있어요" 한 줄이 돌고,
 * 그 아래에 정리한 조건·기본값과 끝난 단계(날짜별 지역 묶기 등)를 보여 줍니다. 끝나면 일정을 바로 보여 줍니다.
 * 짠 뒤에 조건을 고치는 말을 하면 조건을 고치고 다시 짭니다.
 */
export function PlanChat({ aiReady }: { aiReady: boolean }) {
  const [state, setState] = useState<ConversationState>({ conditions: emptyConditions(), asked: [], defaults: [], ready: false });
  const [messages, setMessages] = useState<Message[]>([]);
  const [picked, setPicked] = useState<ChipAnswers>({});
  const [busy, setBusy] = useState<false | 'chat' | 'plan'>(false);
  const [progress, setProgress] = useState<Progress | null>(null);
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
    setBusy('chat');
    const started = performance.now();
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
      // 조건이 다 모였으면 "○○로 정리했어요"라고 다시 묻지 않고 바로 짬
      // 이미 짠 뒤에 조건과 상관없는 말을 했으면 다시 짜지 않고 답만
      const same = state.ready && JSON.stringify(state.conditions) === JSON.stringify(next.conditions);
      if (next.ready && !same) {
        planning = await planTrip(next, notes, started);
        return;
      }
      setMessages((m) => [...m, { role: 'ai', text: reply, question, step: question ? questionStep(next.asked) : undefined, thought: { seconds: (performance.now() - started) / 1000, notes } }]);
    } catch {
      toast('연결이 끊겼어요. 다시 시도해 주세요.');
      setMessages((m) => m.slice(0, -1));
    } finally {
      if (!planning) setBusy(false);
    }
  }

  /**
   * 일정 짜기. 일정이 다 나올 때까지 끝내지 않습니다(true를 돌려주면 아직 짜는 중).
   * 지금은 첫 단계인 날짜별 지역 뼈대(3.3)까지라 그 뒤로는 "일정을 짜고 있어요"에 머뭅니다.
   * 일정 생성(3.4)이 생기면 뼈대를 받은 자리에서 이어 부르고, 결과가 오면 답으로 보여 주고 끝냅니다.
   * 실패하면 "다시 짜기" 버튼이 있는 답을 남기고 끝냅니다.
   */
  async function planTrip(s: ConversationState, notes: string[] = [], started = performance.now()): Promise<boolean> {
    setBusy('plan');
    const base = { summary: summarize(s.conditions), defaultsNote: defaultsNote(s.conditions, s.defaults) };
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
      // TODO(3.4): 여기서 skeleton으로 일정 생성 API를 부르고, 결과를 답으로 넣은 뒤 setProgress(null)·setBusy(false)
      return true;
    } catch {
      return fail('연결이 끊겨 일정을 짜지 못했어요.');
    }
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
  const title = labels.destination ? `${labels.destination} 여행` : '새 여행';

  return (
    <main className="mx-auto flex h-dvh max-w-content flex-col">
      <header className="flex h-header shrink-0 items-center gap-2 px-3">
        <Button asChild variant="ghost" size="icon" aria-label="홈으로">
          <Link href="/">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-title">{title}</h1>
      </header>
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
          {messages.length === 0 ? (
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <Button key={ex} variant="outline" size="sm" disabled={Boolean(busy) || !aiReady} onClick={() => sendText(ex)}>
                  {ex}
                </Button>
              ))}
            </div>
          ) : null}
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
            ) : (
              <Reasoning running seconds={elapsed} runningLabel="말씀을 정리하는 중" />
            )}
          </AiMessage>
        ) : null}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 px-4 pb-4">
        <ChatInput
          busy={Boolean(busy)}
          onSend={sendText}
          placeholder={openQuestion?.placeholder ?? (aiReady ? '어디로, 언제, 누구와 떠나나요?' : '지금은 칩으로만 답할 수 있어요')}
        />
      </div>
    </main>
  );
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
