'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AiMessage, Button, ChatInput, ChipQuestion, ConditionBar, Notice, Skeleton, UserMessage, toast } from '@/components';
import { conditionLabels, emptyConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, ConversationState, GroupId, Question } from '@/lib/agent/questions';
import type { ConditionsRequest, ConditionsResponse } from '@/lib/types';
import { questionStep } from '@/lib/agent/questions';

type Message =
  | { role: 'user'; text: string }
  | { role: 'ai'; text: string; question?: Question | null; step?: string; ready?: boolean };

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
  const endRef = useRef<HTMLDivElement>(null);

  // 중괄호 필수: 최신 브라우저의 scrollIntoView는 Promise를 돌려줘서, 그대로 반환하면 React가 정리 함수로 오해함
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const last = messages.at(-1);
  const openQuestion = last?.role === 'ai' ? last.question ?? null : null;

  async function send(payload: { message?: string; answers?: ChipAnswers }, shown: string) {
    setMessages((m) => [...m, { role: 'user', text: shown }]);
    setBusy(true);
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
      setMessages((m) => [
        ...m,
        { role: 'ai', text: reply, question, step: question ? questionStep(next.asked) : undefined, ready: next.ready },
      ]);
    } catch {
      toast('연결이 끊겼어요. 다시 시도해 주세요.');
      setMessages((m) => m.slice(0, -1));
    } finally {
      setBusy(false);
    }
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
      <div className="px-4">
        <ConditionBar
          dates={labels.dates}
          people={labels.people}
          budget={labels.budget}
          flight={labels.move}
          flightTrip={labels.moveIsFlight || !state.conditions.destination}
          onEdit={() => toast('바꿀 조건을 아래 입력창에 적어 주세요.')}
        />
      </div>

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
              {m.question && m === last ? (
                <QuestionBlock question={m.question} step={m.step} picked={picked} onPick={setPicked} busy={busy} onSubmit={() => sendChips(m.question!)} />
              ) : (
                <p>{m.text}</p>
              )}
              {m.ready && m === last ? (
                <Notice
                  kind="taste"
                  title="조건이 모였어요"
                  action={
                    <Button size="sm" onClick={() => toast('날짜별 동선 뼈대 만들기는 곧 열려요.')}>
                      이 조건으로 짜기
                    </Button>
                  }
                >
                  바꾸고 싶은 게 있으면 아래에 적어 주세요.
                </Notice>
              ) : null}
            </AiMessage>
          ),
        )}

        {busy ? (
          <AiMessage>
            <Skeleton className="h-5 w-48" />
          </AiMessage>
        ) : null}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 px-4 pb-4">
        <ChatInput
          disabled={busy}
          onSend={sendText}
          placeholder={openQuestion?.placeholder ?? (aiReady ? '어디로, 언제, 누구와 떠나나요?' : '지금은 칩으로만 답할 수 있어요')}
        />
      </div>
    </main>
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
