'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarDays, MapPin, Plane, TrainFront, Users, Wallet } from 'lucide-react';
import { AiMessage, Button, ChatInput, ChipQuestion, ConditionBar, Confirmation, type ConfirmationItem, Reasoning, UserMessage, toast } from '@/components';
import { conditionLabels, emptyConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, ConversationState, GroupId, Question } from '@/lib/agent/questions';
import type { ConditionsRequest, ConditionsResponse } from '@/lib/types';
import { editQuestion, questionStep, type EditField } from '@/lib/agent/questions';

type Message =
  | { role: 'user'; text: string }
  | { role: 'ai'; text: string; question?: Question | null; step?: string; ready?: boolean; thought?: Thought; edit?: boolean };

/** AI 답 위 "N초 동안 생각했어요" 줄: 걸린 시간과, 이번 답으로 새로 정리된 조건 */
type Thought = { seconds: number; notes: string[] };

const EXAMPLES = ['이번 주말에 전주 가고 싶어', '2월에 친구 셋이랑 도쿄 2박 3일, 1인 70만 원', '5살 아이랑 제주 3박 4일'];

const ERRORS: Record<string, string> = {
  login_required: '로그인이 풀렸어요. 다시 로그인해 주세요.',
  ai_not_configured: '지금은 글로 답할 수 없어요. 칩으로 골라 주세요.',
  ai_failed: '말을 이해하지 못했어요. 잠시 뒤 다시 보내 주세요.',
};

/** 새 여행 대화 화면. 대화 상태는 여기서 들고 있다가 매번 /api/agent/conditions에 보냅니다. */
export function PlanChat({ aiReady }: { aiReady: boolean }) {
  const [state, setState] = useState<ConversationState>({ conditions: emptyConditions(), asked: [], defaults: [], ready: false });
  const [messages, setMessages] = useState<Message[]>([]);
  const [picked, setPicked] = useState<ChipAnswers>({});
  const [busy, setBusy] = useState(false);
  // 조건이 모였을 때 확인 카드의 답 (새 AI 답이 오면 다시 묻는 중으로)
  const [decision, setDecision] = useState<'pending' | 'accepted'>('pending');
  // 답을 기다린 시간(초). 기다리는 동안 1초마다 늘어남
  const [elapsed, setElapsed] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed((Date.now() - started) / 1000), 1000);
    return () => clearInterval(id);
  }, [busy]);

  // 중괄호 필수: 최신 브라우저의 scrollIntoView는 Promise를 돌려줘서, 그대로 반환하면 React가 정리 함수로 오해함
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const last = messages.at(-1);
  const openQuestion = last?.role === 'ai' ? last.question ?? null : null;

  async function send(payload: { message?: string; answers?: ChipAnswers }, shown: string) {
    setMessages((m) => [...m, { role: 'user', text: shown }]);
    setBusy(true);
    const started = performance.now();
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
      setDecision('pending');
      const thought: Thought = { seconds: (performance.now() - started) / 1000, notes: changedNotes(state, next) };
      setMessages((m) => [
        ...m,
        { role: 'ai', text: reply, question, step: question ? questionStep(next.asked) : undefined, ready: next.ready, thought },
      ]);
    } catch {
      toast('연결이 끊겼어요. 다시 시도해 주세요.');
      setMessages((m) => m.slice(0, -1));
    } finally {
      setBusy(false);
    }
  }

  /** 요약 바의 항목을 누르면 그 조건을 다시 묻습니다(API 호출 없음, 질문 횟수에도 안 셈). 연달아 누르면 앞 질문을 바꿔 끼움 */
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
  const confirmItems: ConfirmationItem[] = [
    item(<MapPin />, '여행지', labels.destination),
    item(<CalendarDays />, '날짜', labels.dates),
    item(<Users />, '인원', labels.people),
    item(<Wallet />, '예산', labels.budget),
    item(labels.moveIsFlight ? <Plane /> : <TrainFront />, labels.moveIsFlight ? '항공권' : '이동', labels.move),
  ];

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
                <Button key={ex} variant="outline" size="sm" disabled={busy || !aiReady} onClick={() => sendText(ex)}>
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
              {m.question && m === last ? (
                <QuestionBlock question={m.question} step={m.step} picked={picked} onPick={setPicked} busy={busy} onSubmit={() => sendChips(m.question!)} />
              ) : (
                <p>{m.text}</p>
              )}
              {m.ready && m === last ? (
                <Confirmation
                  state={decision}
                  title="이 조건으로 일정을 짤까요?"
                  description="바꾸고 싶은 게 있으면 아래 입력창에 적어 주세요."
                  items={confirmItems}
                  confirmLabel="이 조건으로 짜기"
                  acceptedText="이 조건으로 일정을 짜요"
                  disabled={busy}
                  onConfirm={() => {
                    setDecision('accepted');
                    toast('날짜별 동선 뼈대 만들기는 곧 열려요.');
                  }}
                />
              ) : null}
            </AiMessage>
          ),
        )}

        {busy ? (
          <AiMessage>
            <Reasoning running seconds={elapsed} runningLabel="말씀을 정리하는 중" />
          </AiMessage>
        ) : null}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 px-4 pb-4">
        <ChatInput
          busy={busy}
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

/** conditionLabels의 "(기본)" 꼬리를 떼고 기본값 표시로 바꿉니다 */
function item(icon: ReactNode, label: string, value?: string): ConfirmationItem {
  const isDefault = value?.endsWith(' (기본)') ?? false;
  return { icon, label, value: isDefault ? value!.replace(' (기본)', '') : value, isDefault };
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
