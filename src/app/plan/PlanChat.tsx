'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { CalendarClock, CalendarRange, ChevronRight, ClipboardList, Gauge as GaugeIcon, Info, Map as MapIcon, MapPin, MessageSquareText, PencilLine, Share2, ShieldCheck, SquarePlay, Wallet } from 'lucide-react';
import {
  AiMessage, Button, ChatInput, LegalFooter, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
  ChainOfThought, ChipQuestion, ShareForm, ConditionBar, Confirmation, EditRequestBar, Markdown, PlanCard, Reasoning, TripLayout, UserMessage, toast, type ChainOfThoughtStepData, type MapKeys } from '@/components';
import { conditionLabels, emptyConditions, formatWon, summarize, type DefaultField, type TripConditions } from '@/lib/agent/conditions';
import type { ChipAnswers, ConversationState, GroupId, Question } from '@/lib/agent/questions';
import { TURN_STREAM_TYPE, type SavedChatMessage, type TripLoadResponse, type TripPlacesResponse, type TripShareResponse, type ReviseScope, type TripPlan, type TripSkeleton, type TripState, type TurnEvent, type TurnRequest, type TurnResponse, type TurnStep, type VideoSummary } from '@/lib/types';
import { readTurnStream } from '@/lib/agent/turn-stream';
import { crossedWarning, gaugePercent, gaugeRemaining } from '@/lib/billing/gauge';
import { youtubeIdsIn } from '@/lib/agent/youtube-link';
import { PlanMap, TripResult, useTripView } from './TripResult';
import { NavButton, useAppNav } from '@/screens/AppShell';
import { PlaceDetailPanel, selectedPlace } from './PlaceDetailPanel';
import { applySwap, ro, swapItem, swapMessage, type SwapOption } from '@/lib/agent/swap';
import type { PlanItem } from '@/lib/agent/plan';
import type { Place } from '@/lib/places/types';
import { placesToFetch, withFreshPlaces } from '@/lib/trips/saved';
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
      /** 이 화면에서만 보이는 안내(저장하지 않음). 예: 다시 연 여행이 일정을 짜다 멈춤 */
      local?: boolean;
      edit?: boolean;
      plan?: TripPlan;
      changed?: number[];
      /** 여러 날을 한 번에 고치기 전 확인(게이지를 대략 얼마나 쓰는지) */
      confirm?: PendingEdit;
      /** 일정을 짜거나 고친 답: 거친 단계(접힌 ChainOfThought로 보임). 있으면 thought 대신 */
      chain?: Chain;
    };

/** 끝난 단계 기록: 새 일정이면 progress(정리한 조건·뼈대)가 있음. notes는 생각 줄에 붙던 말(바뀐 조건·영상·게이지) */
type Chain = { progress: Progress | null; steps: StepLine[]; notes: string[] };

/** 확인을 기다리는 여러 날 수정. 진행하면 scope를 그대로 보내 범위를 다시 정하지 않음 */
type PendingEdit = { message: string; scope: ReviseScope; state: 'pending' | 'accepted' | 'rejected' };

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

const INITIAL: TripState = { phase: 'collecting', conditions: emptyConditions(), asked: [], defaults: [], ready: false, skeleton: null, plan: null, tripId: null, gauge: null, videos: [], instant: null };

type TurnCall = { ok: true; data: TurnResponse } | { ok: false; error: string | null };

/** 진행 중인 단계와 끝난 단계(서버가 흘려 보낸 순서대로) */
type StepLine = { step: TurnStep; status: 'start' | 'done' | 'failed' };

/** 에이전트 단계 말: [하는 중, 끝남, 아직 안 함(대기)] */
const STEP_TEXT: Record<TurnStep, [string, string, string]> = {
  router: ['말씀을 이해하는 중', '말씀을 이해했어요', '말씀 이해하기'],
  concierge: ['조건을 정리하는 중', '조건을 정리했어요', '조건 정리하기'],
  area: ['날짜별로 돌 지역을 묶는 중', '날짜별로 돌 지역을 묶었어요', '날짜별 지역 묶기'],
  youtube: ['이 여행지 유튜브 영상을 찾아 읽는 중', '이 여행지 유튜브 영상을 찾아 읽었어요', '유튜브 영상 찾아 읽기'],
  video: ['넣어 주신 영상 속 장소를 찾는 중', '영상 속 장소를 찾아봤어요', '영상 속 장소 찾기'],
  scout: ['실제 장소 후보를 모으는 중', '장소 후보를 모았어요', '장소 후보 모으기'],
  day: ['장소를 고르고 시간표를 짜는 중', '장소를 고르고 시간표를 짰어요', '장소 고르고 시간표 짜기'],
  checker: ['영업시간·이동을 검수하는 중', '영업시간·이동을 검수했어요', '영업시간·이동 검수하기'],
  budget: ['예산을 계산하는 중', '예산을 계산했어요', '예산 계산하기'],
  revise: ['고칠 날을 다시 짜는 중', '고칠 날을 다시 짰어요', '고칠 날 다시 짜기'],
};

/**
 * 에이전트 한 차례. 무엇을 할지는 서버가 정함(웹·앱 공통 주소).
 * 진행 상황 스트림(3.11)으로 받아 단계가 끝날 때마다 onStep. 30초 동안 아무것도(10초마다 오는 ping도) 안 오면 끊긴 것으로 봄.
 */
async function callTurn(body: TurnRequest, onStep?: (e: Extract<TurnEvent, { type: 'step' }>) => void): Promise<TurnCall> {
  try {
    const res = await fetch('/api/agent/turn', { method: 'POST', headers: { 'content-type': 'application/json', accept: TURN_STREAM_TYPE }, body: JSON.stringify(body) });
    if (res.body && res.headers.get('content-type')?.includes(TURN_STREAM_TYPE)) {
      const out = await readTurnStream(res.body, (e) => {
        if (e.type === 'step') onStep?.(e);
      });
      if (!out.ok) return { ok: false, error: null };
      return out.last.type === 'result' ? { ok: true, data: out.last.response } : { ok: false, error: out.last.error };
    }
    // 스트림 전에 난 오류(로그인·잘못된 요청)는 JSON
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data: data as TurnResponse } : { ok: false, error: typeof data.error === 'string' ? data.error : '' };
  } catch {
    return { ok: false, error: null };
  }
}

/**
 * 새 여행 대화 화면. 대화 상태(TripState)는 여기서 들고 있다가 매번 /api/agent/turn 하나에 보냅니다.
 * 다음에 무엇을 할지(질문·일정 짜기·고칠 날만 다시 짜기)는 서버 오케스트레이터가 정하고, 화면은 응답의 continue를 따라 다시 부르기만 합니다.
 * 조건이 다 모이면 서버가 planning으로 넘기고, 일정이 다 나올 때까지 "일정을 짜고 있어요"(ChainOfThought)가 돌며
 * 그 아래에 정리한 조건·기본값과 끝난 단계(날짜별 지역 묶기 등)를 보여 줍니다. 끝나면 일정을 바로 보여 줍니다.
 */
export function PlanChat({ aiReady, mapKeys, tripId }: { aiReady: boolean; mapKeys: MapKeys; /** 저장한 여행 다시 열기(5.1) */ tripId?: string | null }) {
  const [state, setState] = useState<TripState>(INITIAL);
  const [messages, setMessages] = useState<Message[]>([]);
  // 저장한 여행을 불러오는 중(5.1). 실패하면 'failed'
  const [loading, setLoading] = useState<boolean | 'failed'>(Boolean(tripId));
  const [picked, setPicked] = useState<ChipAnswers>({});
  const [busy, setBusy] = useState<false | 'chat' | 'plan' | 'revise' | 'video' | 'places'>(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  // 이번 요청(이어 부르기 포함)에서 서버가 알려 준 단계들
  const [steps, setStepsState] = useState<StepLine[]>([]);
  // 답이 끝난 뒤 그 차례의 단계를 답에 남기려고 최신 값을 ref에도 둠
  const stepsRef = useRef<StepLine[]>([]);
  const setSteps = (ls: StepLine[]) => {
    stepsRef.current = ls;
    setStepsState(ls);
  };
  const onStep = (e: { step: TurnStep; status: StepLine['status'] }) => {
    const ls = stepsRef.current;
    const i = ls.findIndex((l) => l.step === e.step);
    setSteps(i < 0 ? [...ls, { step: e.step, status: e.status }] : ls.map((l, j) => (j === i ? { ...l, status: e.status } : l)));
  };
  // 결과 칸: changed는 마지막 수정으로 바뀐 날, version은 새 일정마다 1씩 늘려 결과 칸을 처음 상태(바뀐 날 먼저)로 다시 그림
  const [shown, setShown] = useState<{ changed: number[]; version: number }>({ changed: [], version: 0 });
  // 일정·게이지·shown이 그대로면 같은 객체(결과 화면 memo가 대화 변화에 다시 그리지 않게)
  const trip = useMemo(() => (state.plan ? { plan: state.plan, gauge: state.gauge, ...shown } : null), [state.plan, state.gauge, shown]);
  // 날짜 탭·일정 카드·지도 핀이 함께 보는 날과 장소
  const view = useTripView(trip);
  // 결과 화면(지도·일정·예산·예약)이 열렸는지. 대화 속 일정 카드를 누르면 엶
  const [resultOpen, setResultOpen] = useState(false);
  // 답을 기다리기 시작한 시각(ms, 기다리지 않으면 0). 초 세기는 Ticking이 자기만 1초마다 다시 그림(PlanChat 전체를 매초 다시 그리지 않게)
  const [waitStart, setWaitStart] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  // 최신 일정 카드가 대화 스크롤에서 안 보이면 입력창 위에 바로가기를 띄움
  const scrollRef = useRef<HTMLDivElement>(null);
  const planCardRef = useRef<HTMLDivElement>(null);
  const [planCardHidden, setPlanCardHidden] = useState(false);

  // 조건 정리 → 일정 짜기로 넘어가도 시간은 이어서 셈
  const waiting = Boolean(busy);
  useEffect(() => setWaitStart(waiting ? Date.now() : 0), [waiting]);

  // 중괄호 필수: 최신 브라우저의 scrollIntoView는 Promise를 돌려줘서, 그대로 반환하면 React가 정리 함수로 오해함
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  // 마지막으로 저장한 요청 본문(같은 내용은 다시 저장하지 않음)
  const saved = useRef<string | null>(null);
  const nav = useAppNav();
  // 결과 화면이 열리면 데스크톱 사이드바를 잠시 접음(지도 자리)
  const setNavResult = nav?.setResultOpen;
  useEffect(() => setNavResult?.(resultOpen), [resultOpen, setNavResult]);
  // 공유 링크(5.2): 창이 열렸는지, 주소(만드는 중이면 null), 공유를 끄는 중
  const [shareOpen, setShareOpen] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [unsharing, setUnsharing] = useState(false);

  // 저장한 여행 다시 열기(5.1): 대화·일정만(구글 장소 내용은 일정 카드를 처음 열 때 ensurePlaces로)
  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    void loadTrip(tripId).then((data) => {
      if (!alive) return;
      if (!data) {
        setLoading('failed');
        return;
      }
      const chat = fromSavedChat(data.chat, data.state.plan);
      saved.current = saveBody(data.state, chat);
      listed.current = listKey(data.state);
      setState(data.state);
      // 일정을 짜다 창을 닫은 여행: 멈춘 단계부터 이어 짜는 버튼
      setMessages(data.state.phase === 'planning' && !data.state.plan ? [...chat, { role: 'ai', text: '일정을 짜다가 멈췄어요. 이어서 짜 볼게요.', retry: true, local: true }] : chat);
      setShown((v) => ({ changed: [], version: v.version + 1 }));
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [tripId]);

  // 사이드바 목록에 보이는 값(제목·날짜·장소 수)을 마지막으로 맞춘 때
  const listed = useRef<string | null>(null);
  const refreshTrips = nav?.refreshTrips;

  // 로그인한 사람의 새 대화는 첫 차례에 서버가 여행을 만듦(5.1): 새로 고쳐도 이어지게 주소에 여행 ID를 남김(사이드바 목록도 이때 다시 받음)
  useEffect(() => {
    const id = state.tripId;
    if (id && new URLSearchParams(window.location.search).get('trip') !== id) window.history.replaceState(null, '', `/plan?trip=${id}`);
  }, [state.tripId]);

  // 여행이 있으면 바뀔 때마다 저장(일정 전 대화도). 답을 기다리는 중엔 미뤘다가 끝나면 한 번에. 같은 내용이면 다시 보내지 않음
  useEffect(() => {
    if (busy || loading || !state.tripId) return;
    const body = saveBody(state, messages);
    if (body === saved.current) return;
    const id = state.tripId;
    const key = listKey(state);
    const timer = setTimeout(() => {
      void fetch(`/api/trips/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body })
        .then((res) => {
          if (!res.ok) return console.warn('[plan] 저장 실패', res.status);
          saved.current = body;
          // 여행지·날짜가 정해지거나 일정이 나오면 사이드바 줄도 바뀜
          if (listed.current !== key) {
            listed.current = key;
            refreshTrips?.();
          }
        })
        .catch(() => console.warn('[plan] 저장 실패(연결)'));
    }, 800);
    return () => clearTimeout(timer);
  }, [state, messages, busy, loading, refreshTrips]);

  const last = messages.at(-1);
  const openQuestion = last?.role === 'ai' ? last.question ?? null : null;

  /**
   * 다시 연 여행(5.1)의 구글 장소 내용(이름·평점·영업시간)을 받아 일정에 채움. 받을 게 없으면 그대로.
   * 구글 비용이 드는 곳이라 일정 카드를 처음 열 때와 수정 말을 보내기 전에만 부름. 못 받은 곳은 다음에 다시 시도
   */
  async function ensurePlaces(s: TripState): Promise<TripState> {
    const ids = s.plan && s.tripId ? placesToFetch(s.plan) : [];
    if (!ids.length || !s.plan) return s;
    setBusy('places');
    let fresh = new Map<string, Place>();
    let failed = ids.length;
    try {
      const res = await fetch(`/api/trips/${s.tripId}/places`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }) });
      if (res.ok) {
        const data = (await res.json()) as TripPlacesResponse;
        fresh = new Map(data.places.map((p) => [p.providerPlaceId, p]));
        failed = data.failed.length;
      }
    } catch {
      // 연결이 끊기면 모두 못 받은 것으로(다음에 다시 시도)
    }
    if (failed) toast(`장소 ${failed}곳의 정보를 불러오지 못했어요. 다시 열면 한 번 더 불러올게요.`);
    const next = { ...s, plan: withFreshPlaces(s.plan, fresh) };
    setState(next);
    setBusy(false);
    return next;
  }

  /** 대화 속 일정 카드: 다시 연 여행이면 장소 내용을 받은 뒤 결과 화면을 엶 */
  async function openResult() {
    if (busy) return;
    await ensurePlaces(state);
    setResultOpen(true);
  }

  /** 말·칩 답 보내기. 조건 이해 실패(HTTP 오류)면 보낸 말을 지우고 알림 */
  async function send(payload: { message?: string; answers?: ChipAnswers }, shownText: string) {
    setMessages((m) => [...m, { role: 'user', text: shownText }]);
    // 다시 연 여행이면 장소 이름이 있어야 고칠 날을 제대로 고름
    const current = await ensurePlaces(state);
    const started = performance.now();
    const planned = current.phase === 'planned' && Boolean(current.plan);
    // 일정이 있으면 글은 대개 수정(서버가 정함). 링크면 영상 반영 수정
    setBusy(planned && payload.message ? (youtubeIdsIn(payload.message).length ? 'video' : 'revise') : 'chat');
    setSteps([]);
    const r = await callTurn({ state: current, lastQuestion: openQuestion?.text ?? null, ...payload }, onStep);
    if (!r.ok) {
      fromResult.current = false;
      setBusy(false);
      toast(r.error === null ? '연결이 끊겼어요. 다시 시도해 주세요.' : ERRORS[r.error] ?? '잠시 문제가 생겼어요. 다시 시도해 주세요.');
      setMessages((m) => m.slice(0, -1));
      return;
    }
    setPicked({});
    await follow(r.data, current, started, changedNotes(current, r.data.state), payload.message);
  }

  /**
   * 응답 하나를 화면에 반영하고, continue면 같은 상태로 다시 부름(일정이 다 나올 때까지 "일정을 짜고 있어요"에 머묾).
   * 단계 사이 실패(HTTP 오류)는 "다시 짜기" 버튼이 있는 답으로 남김(상태는 멈춘 단계에 있어 continue로 이어 감).
   */
  async function follow(res: TurnResponse, before: TripState, started: number, notes: string[], said?: string) {
    let r = res;
    const thought = (extra: string[] = []) => ({ seconds: (performance.now() - started) / 1000, notes: [...notes, ...extra] });
    const city = r.state.conditions.destination?.city ?? '여행지';
    let last: Progress | null = null;
    while (r.continue) {
      setState((prev) => keepSame(prev, r.state));
      const s = r.state;
      setBusy('plan');
      last = { summary: summarize(s.conditions), defaultsNote: defaultsNote(s.conditions, s.defaults), skeleton: s.skeleton, videos: s.videos.length };
      setProgress(last);
      const next = await callTurn({ state: s, continue: true }, onStep);
      if (!next.ok) {
        setProgress(null);
        setBusy(false);
        const text = next.error === null ? '연결이 끊겨 일정을 짜지 못했어요.' : `${(s.skeleton ? SCHEDULE_ERRORS : PLAN_ERRORS)[next.error] ?? '잠시 문제가 생겼어요.'} 잠시 뒤 다시 짜 볼게요.`;
        setMessages((m) => [...m, { role: 'ai', text, thought: thought(), retry: true }]);
        // 결과 화면에서 보낸 말이면 "다시 짜기"가 있는 대화로 돌아감(모바일)
        if (fromResult.current && !window.matchMedia('(min-width: 1024px)').matches) setResultOpen(false);
        fromResult.current = false;
        return;
      }
      r = next.data;
    }
    setState((prev) => keepSame(prev, r.state));
    setProgress(null);
    setBusy(false);
    const videoNote = r.video ? [videoNoteText(r.video, city)] : [];
    const add = (m: Message) => setMessages((ms) => [...ms, m]);
    // 결과 화면에서 보낸 말: 일정이 바뀌면 결과를 연 채로 알림만, 되묻거나(확인·질문·답) 실패하면 대화로 돌아가 보여 줌
    const wasFromResult = fromResult.current;
    fromResult.current = false;
    if (wasFromResult) {
      if (r.kind === 'edit') toast(r.changed.length ? `${r.changed.join('·')}일차를 고쳤어요` : '일정을 고쳤어요');
      else if (r.kind === 'plan') toast('일정을 다시 짰어요');
      // 데스크톱은 대화가 옆에 보이니 그대로 둠
      else if (!window.matchMedia('(min-width: 1024px)').matches) setResultOpen(false);
    }
    switch (r.kind) {
      case 'plan':
        setShown((v) => ({ changed: [], version: v.version + 1 }));
        add({ role: 'ai', text: r.reply, plan: r.state.plan!, chain: { progress: last && { ...last, skeleton: r.state.skeleton }, steps: stepsRef.current, notes: [...notes, ...videoNote] } });
        return;
      case 'edit': {
        const gauge = r.state.gauge;
        const prev = before.gauge;
        if (prev && gauge) {
          if (gaugeRemaining(gauge) <= 0 && gaugeRemaining(prev) > 0) toast('수정 게이지를 다 썼어요.');
          else if (crossedWarning(prev, gauge)) toast(`수정 게이지가 ${gaugePercent(gaugeRemaining(gauge), gauge.limit)}% 남았어요.`);
        }
        const used = gauge && r.charged > 0 ? [`수정 게이지 ${gaugePercent(r.charged, gauge.limit)}% 사용`] : [];
        setShown((v) => ({ changed: r.changed, version: v.version + 1 }));
        add({ role: 'ai', text: r.reply, plan: r.state.plan!, changed: r.changed, chain: { progress: null, steps: stepsRef.current, notes: [...notes, ...videoNote, ...used] } });
        return;
      }
      case 'confirm':
        add({ role: 'ai', text: r.reply, thought: thought(), confirm: { message: said ?? '', scope: r.scope!, state: 'pending' } });
        return;
      case 'failed':
        if (r.stage === 'revise') {
          add({ role: 'ai', text: `${SCHEDULE_ERRORS[r.error ?? ''] ?? '잠시 문제가 생겼어요.'} 일정은 그대로 두었어요. 다시 말씀해 주세요.`, thought: thought() });
        } else {
          add({ role: 'ai', text: `${(r.stage === 'plan' ? SCHEDULE_ERRORS : PLAN_ERRORS)[r.error ?? ''] ?? '잠시 문제가 생겼어요.'} 잠시 뒤 다시 짜 볼게요.`, thought: thought(), retry: true });
        }
        return;
      default:
        add({ role: 'ai', text: r.reply, question: r.question, step: r.question ? questionStep(r.state) : undefined, thought: thought(videoNote) });
    }
  }

  /** 실패 뒤 "다시 짜기": 멈춘 단계부터 이어서 */
  async function retryPlan() {
    if (busy || state.phase !== 'planning') return;
    const started = performance.now();
    setBusy('plan');
    setSteps([]);
    await follow({ kind: 'progress', stage: 'conditions', state, reply: '', question: null, continue: true, changed: [], charged: 0, video: null }, state, started, []);
  }

  /** 여러 날 수정 확인 카드에 답함. 진행하면 확인받은 범위 그대로 고침 */
  async function answerEdit(index: number, accept: boolean) {
    const m = messages[index];
    if (busy || m?.role !== 'ai' || m.confirm?.state !== 'pending') return;
    const pending = m.confirm;
    setMessages((ms) => ms.map((x, i) => (i === index && x.role === 'ai' && x.confirm ? { ...x, confirm: { ...x.confirm, state: accept ? 'accepted' : 'rejected' } } : x)));
    if (!accept) return;
    const started = performance.now();
    setBusy(youtubeIdsIn(pending.message).length ? 'video' : 'revise');
    setSteps([]);
    const r = await callTurn({ state, confirm: { message: pending.message, scope: pending.scope } }, onStep);
    if (!r.ok) {
      setBusy(false);
      setMessages((ms) => [...ms, { role: 'ai', text: r.error === null ? '연결이 끊겨 고치지 못했어요. 일정은 그대로 두었어요.' : `${SCHEDULE_ERRORS[r.error] ?? '잠시 문제가 생겼어요.'} 일정은 그대로 두었어요. 다시 말씀해 주세요.`, thought: { seconds: (performance.now() - started) / 1000, notes: [] } }]);
      return;
    }
    await follow(r.data, state, started, []);
  }

  /**
   * 장소 상세의 "다른 곳으로 바꾸기"에서 고른 곳을 일정에 넣음(4.8, AI·게이지 없음). 서버가 다시 맞춘 그날·예산을 그대로 씀.
   * 찾는 사이 대화 수정으로 그날이 바뀌었으면 넣지 않음. 결과 칸은 그대로 두고(같은 version) 새 곳을 고른 채로, 대화엔 바뀐 일정 카드를 남김
   */
  function applySwapOption(option: SwapOption, from: PlanItem) {
    const plan = state.plan;
    const to = swapItem(option);
    if (busy || !plan || !to || !plan.days.some((d) => d.day === option.day.day && d.items.some((i) => i.candidateId === from.candidateId))) {
      toast('일정이 바뀌어서 넣지 못했어요. 다시 눌러 주세요.');
      return;
    }
    const next = applySwap(plan, option);
    setState((s) => ({ ...s, plan: next }));
    setShown((v) => ({ ...v, changed: [option.day.day] }));
    view?.setSelected(option.candidateId);
    const text = swapMessage(option.day.day, from.place.name, to.place.name);
    setMessages((ms) => [...ms, { role: 'ai', text, plan: next, changed: [option.day.day] }]);
    toast(`${to.place.name}${ro(to.place.name)} 바꿨어요.`);
  }

  /** 공유 창 열기: 아직 저장 전이면 먼저 저장하고 공유 주소를 받음(이미 공유 중이면 같은 주소) */
  async function openShare() {
    const id = state.tripId;
    if (!id || busy) return;
    setShareOpen(true);
    setShareLink(null);
    try {
      const body = saveBody(state, messages);
      if (body !== saved.current) {
        const put = await fetch(`/api/trips/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body });
        if (put.ok) saved.current = body;
      }
      const res = await fetch(`/api/trips/${id}/share`, { method: 'POST' });
      if (!res.ok) throw new Error(String(res.status));
      setShareLink(((await res.json()) as TripShareResponse).url);
    } catch {
      setShareOpen(false);
      toast('공유 링크를 만들지 못했어요. 다시 시도해 주세요.');
    }
  }

  /** 공유 그만하기: 그 주소는 더는 열리지 않음(다시 공유하면 새 주소) */
  async function stopShare() {
    const id = state.tripId;
    if (!id || unsharing) return;
    setUnsharing(true);
    const res = await fetch(`/api/trips/${id}/share`, { method: 'DELETE' }).catch(() => null);
    setUnsharing(false);
    if (!res?.ok) return void toast('공유를 끄지 못했어요. 다시 시도해 주세요.');
    setShareOpen(false);
    setShareLink(null);
    toast('공유를 껐어요. 보냈던 링크는 더는 열리지 않아요.');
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

  // 모바일 결과 화면(수정 바·"실내로 바꾸기")에서 보낸 말: 결과를 연 채로 처리하고, 되물을 때만 대화로 돌아감
  const fromResult = useRef(false);
  function sendFromResult(text: string) {
    if (busy) return void toast('지금 하던 일이 끝나면 다시 보내 주세요.');
    fromResult.current = true;
    sendText(text);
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

  // 상단 바(블러) 밑으로 들어간 것도 안 보이는 것으로: 위쪽은 상단 바 높이만큼 뺌
  useEffect(() => {
    const root = scrollRef.current;
    const card = planCardRef.current;
    if (!root || !card) {
      setPlanCardHidden(false);
      return;
    }
    const top = parseFloat(getComputedStyle(root).getPropertyValue('--top-bar')) || 0;
    const io = new IntersectionObserver(([e]) => setPlanCardHidden(!e.isIntersecting), { root, rootMargin: `-${Math.round(top)}px 0px 0px 0px` });
    io.observe(card);
    return () => io.disconnect();
  }, [latestPlan, loading]);
  // 목적지가 정해지기 전엔 제목 없음(새 여행 첫 화면은 가운데 인사가 대신함)
  const title = labels.destination ? `${labels.destination} 여행` : null;

  const usage = trip?.gauge ? { remaining: gaugeRemaining(trip.gauge), total: trip.gauge.limit } : undefined;

  // 결과 화면(TripResult·PlanMap은 memo)에 넘기는 값은 일정·고른 날·장소가 바뀔 때만 새로 만듦.
  // 결과가 닫혀 있으면 기다림(busy)도 넘기지 않아, 칩을 누르는 등 대화 쪽 변화에 숨은 결과 화면이 다시 그려지지 않음
  const resultBusy = resultOpen && Boolean(busy);
  const onSwap = useStableEvent(applySwapOption);
  const onResultEdit = useStableEvent((text: string) => {
    // 답을 기다리는 중엔 수정 요청 막대처럼 보내지 않음
    if (busy) return void toast('지금 하던 일이 끝나면 다시 눌러 주세요.');
    sendFromResult(text);
  });
  const onBudget = useCallback((budget: NonNullable<TripPlan['budget']> | null) => setState((s) => (s.plan ? { ...s, plan: { ...s.plan, budget } } : s)), []);
  const conditions = state.conditions;
  const detail = useMemo(
    () =>
      trip && view && selectedPlace(trip.plan, view) ? (
        <PlaceDetailPanel key={view.selected} inline plan={trip.plan} conditions={conditions} view={view} disabled={resultBusy} onSwap={onSwap} />
      ) : null,
    [trip, view, conditions, resultBusy, onSwap],
  );

  const input = (
    <ChatInput
      busy={Boolean(busy) || Boolean(loading)}
      onSend={sendText}
      usage={usage}
      placeholder={openQuestion?.placeholder ?? (aiReady ? '어디로, 언제, 누구와 떠나나요?' : '지금은 칩으로만 답할 수 있어요')}
    />
  );

  // 약관 링크(개인정보처리방침·이용약관)는 새 여행 첫 화면 맨 아래 가운데에만
  const legal = <LegalFooter copyright={false} className="mt-2" />;

  // 새 여행 첫 화면: 가운데에 인사 한 줄과 입력창, 그 아래 예시. 첫 말을 보내면 평소 대화 배치로
  const chat =
    messages.length === 0 && !loading && !busy ? (
      <main className="flex h-full flex-col px-4 pb-4">
        <div className="flex flex-1 flex-col items-center justify-center gap-6 pb-[10vh]">
          <div className="flex flex-col items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/plavel-logo.png" alt="" className="h-12 w-auto" />
            {/* 모바일은 이름 뒤에서 줄을 바꿈("어디로"에서 끊기지 않게) */}
            <h2 className="text-center text-large-title font-medium!">
              {nav?.nickname ? (
                <>
                  {nav.nickname}님,
                  <br className="lg:hidden" /> 어디로 떠나볼까요?
                </>
              ) : (
                '어디로 떠나볼까요?'
              )}
            </h2>
          </div>
          <div className="w-full">{input}</div>
          <div className="flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((ex) => (
              <Button key={ex} variant="outline" size="sm" disabled={!aiReady} onClick={() => sendText(ex)}>
                {ex}
              </Button>
            ))}
          </div>
        </div>
        {legal}
      </main>
    ) : (
      <main className="flex h-full flex-col">
        {/* 대화는 맨 위부터 스크롤되고 상단 바(블러·그라데이션, 조건 요약 바 포함)가 그 위에 겹침. 첫 줄이 가리지 않게 바 높이만큼 띄움 */}
        <div ref={scrollRef} className="flex flex-1 flex-col gap-6 overflow-y-auto px-5 pt-[calc(var(--top-bar)+0.5rem)] pb-6">
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <UserMessage key={i}>{m.text}</UserMessage>
            ) : (
              <AiMessage key={i}>
                {m.chain ? (
                  <ChainOfThought steps={chainSteps(m.chain, true)} doneTitle={chainDoneTitle(m.chain)} />
                ) : m.thought ? (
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
                      <Button size="sm" variant="outline" className="self-start" disabled={Boolean(busy)} onClick={() => void retryPlan()}>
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
                    onConfirm={() => void answerEdit(i, true)}
                    onDeny={() => void answerEdit(i, false)}
                  />
                ) : m.plan ? (
                  <>
                    {/* 요약 · 이렇게 짠 이유 · 날마다 · 꼭 챙길 곳 · 예산(composePlanReply, 마크다운) */}
                    <Markdown>{m.text}</Markdown>
                    {/* 일정은 결과 화면에. 카드를 누르면 열림(최신 일정만, 고치기 전 버전은 흐리게) */}
                    <div ref={i === latestPlan ? planCardRef : undefined}>
                      <PlanCard
                        title={`${labels.destination ?? '여행'} 일정`}
                        dates={planDates(m.plan)}
                        meta={planMeta(m.plan)}
                        badge={m.changed?.length ? `${m.changed.join('·')}일차 바뀜` : undefined}
                        stale={i !== latestPlan}
                        onClick={() => void openResult()}
                      />
                    </div>
                  </>
                ) : m.question && m === last ? (
                  <QuestionBlock question={m.question} step={m.step} picked={picked} onPick={setPicked} busy={Boolean(busy)} onSubmit={() => sendChips(m.question!)} />
                ) : (
                  <p>{m.text}</p>
                )}
              </AiMessage>
            ),
          )}

          {loading === true ? (
            <AiMessage>
              <Reasoning running runningLabel="저장한 여행을 불러오는 중" />
            </AiMessage>
          ) : loading === 'failed' ? (
            <AiMessage>
              <p>여행을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
              <Button asChild size="sm" variant="outline" className="self-start">
                <Link href="/">새 여행 시작</Link>
              </Button>
            </AiMessage>
          ) : null}

          {busy ? (
            <AiMessage>
              {busy === 'plan' && progress ? (
                <Ticking since={waitStart}>{(elapsed) => <ChainOfThought running steps={chainSteps({ progress, steps, notes: [] }, false)} runningTitle={`일정을 짜고 있어요 · ${Math.floor(elapsed)}초`} />}</Ticking>
              ) : busy === 'places' ? (
                <Ticking since={waitStart}>{(elapsed) => <Reasoning running seconds={elapsed} runningLabel="장소 정보를 불러오는 중" />}</Ticking>
              ) : busy === 'revise' || busy === 'video' ? (
                <Ticking since={waitStart}>
                  {(elapsed) => (
                    <ChainOfThought
                      running
                      steps={chainSteps({ progress: null, steps, notes: [] }, false)}
                      runningTitle={`${busy === 'video' ? '영상을 보고 일정을 고치고 있어요' : '일정을 고치고 있어요'} · ${Math.floor(elapsed)}초`}
                    />
                  )}
                </Ticking>
              ) : (
                <Ticking since={waitStart}>{(elapsed) => <Reasoning running seconds={elapsed} runningLabel="말씀을 정리하는 중" />}</Ticking>
              )}
            </AiMessage>
          ) : null}
          <div ref={endRef} />
        </div>

        <div className="relative shrink-0 px-4 pb-4">
          {/* 일정 카드가 스크롤로 사라지면 입력창 위 가운데에 바로가기(누르면 카드와 같이 결과 화면을 엶) */}
          {latestPlan >= 0 && planCardHidden && !resultOpen && !busy ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-full flex justify-center pb-2">
              <Button
                variant="outline"
                size="sm"
                className="pointer-events-auto rounded-full shadow-md motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1"
                onClick={() => void openResult()}
              >
                <CalendarRange className="text-primary" />
                일정 보기
                <ChevronRight />
              </Button>
            </div>
          ) : null}
          {input}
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
          <NavButton />
        </>
      }
      title={title ? <h1 className="truncate text-subtitle">{title}</h1> : null}
      subheader={
        // 조건 요약 바는 조건이 다 모인 뒤에만(칩으로 묻는 동안엔 "미정"투성이라 숨김)
        state.ready && messages.length ? (
          <ConditionBar
            dates={labels.dates}
            datesShort={labels.datesShort}
            people={labels.people}
            budget={labels.budget}
            flight={labels.move}
            flightTrip={labels.moveIsFlight || !state.conditions.destination}
            onEdit={askEdit}
          />
        ) : null
      }
      actions={
        state.tripId && state.phase === 'planned' ? (
          <>
            <Button size="icon" variant="ghost" aria-label="공유" onClick={() => void openShare()} disabled={Boolean(busy)}>
              <Share2 />
            </Button>
            <Dialog open={shareOpen} onOpenChange={(open) => !unsharing && setShareOpen(open)}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>일정 공유하기</DialogTitle>
                  <DialogDescription>링크를 받은 사람은 로그인 없이 볼 수 있어요.</DialogDescription>
                </DialogHeader>
                <ShareForm url={shareLink} title={`${labels.destination ?? ''} 여행`.trim()} onStop={() => void stopShare()} stopping={unsharing} />
              </DialogContent>
            </Dialog>
          </>
        ) : undefined
      }
      chat={chat}
      result={
        trip && view ? (
          <TripResult
            key={trip.version}
            plan={trip.plan}
            conditions={conditions}
            changed={trip.changed}
            view={view}
            busy={resultBusy}
            detail={detail}
            onBudget={onBudget}
            onEdit={onResultEdit}
          />
        ) : undefined
      }
      map={trip && view ? <PlanMap plan={trip.plan} view={view} keys={mapKeys} /> : undefined}
      editBar={
        trip ? (
          <EditRequestBar
            usage={usage}
            disabled={Boolean(busy) && !fromResult.current}
            busy={Boolean(busy) && fromResult.current}
            busyLabel={editBusyLabel(steps)}
            onSend={sendFromResult}
          />
        ) : undefined
      }
    />
  );
}

/** 저장한 여행 불러오기(5.1). 실패하면 null */
async function loadTrip(id: string): Promise<TripLoadResponse | null> {
  try {
    const res = await fetch(`/api/trips/${id}`);
    return res.ok ? ((await res.json()) as TripLoadResponse) : null;
  } catch {
    return null;
  }
}

/** 저장할 대화 글: 일정 카드는 일정 대신 자리만, 칩 질문·확인 카드는 글만 */
function toSavedChat(messages: Message[]): SavedChatMessage[] {
  return messages.filter((m) => m.role === 'user' || !m.local).map((m) =>
    m.role === 'user' ? { role: 'user', text: m.text } : { role: 'ai', text: m.text, ...(m.plan ? { plan: true } : {}), ...(m.changed?.length ? { changed: m.changed } : {}) },
  );
}

/** 저장된 대화 글 → 화면 글. 일정 카드 자리에는 지금 일정(예전 카드는 흐리게 보임) */
function fromSavedChat(chat: SavedChatMessage[], plan: TripPlan | null): Message[] {
  return chat.map((m) => (m.role === 'user' ? m : { role: 'ai', text: m.text, ...(m.plan && plan ? { plan } : {}), ...(m.changed ? { changed: m.changed } : {}) }));
}

/** 사이드바 줄에 보이는 값(바뀌면 목록을 다시 받음) */
function listKey(s: TripState): string {
  const c = s.conditions;
  return JSON.stringify([s.tripId, c.destination?.city ?? null, c.startDate, c.endDate, s.plan ? s.plan.days.length : 0]);
}

/** PUT /api/trips/:id 본문 */
function saveBody(state: TripState, messages: Message[]): string {
  return JSON.stringify({ state, chat: toSavedChat(messages) });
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

/** 넣은 영상 결과 한 줄(생각 줄에 붙임) */
function videoNoteText(v: VideoSummary, city: string): string {
  if (!v.matched) return v.otherCity ? `영상은 ${v.otherCity} 영상 같아 ${city}에선 찾지 못했어요` : v.error ? '영상을 읽지 못했어요' : `영상 속 장소를 ${city}에서 찾지 못했어요`;
  return `영상 속 장소 ${v.extracted}곳 중 ${v.matched}곳을 찾아 ${v.used}곳을 넣었어요`;
}

/** 수정 바의 처리 중 글자: 지금 하는 단계(서버가 알려 준 마지막 시작 단계), 없으면 기본 */
function editBusyLabel(steps: StepLine[]): string {
  const now = [...steps].reverse().find((l) => l.status !== 'done' && l.step !== 'concierge');
  return now ? STEP_TEXT[now.step][0] : '일정을 고치고 있어요';
}

/** 새 일정 단계 순서. youtube는 서버가 즉석 검색을 할 때만, video는 넣은 영상이 있을 때만 */
const PLAN_ORDER: TurnStep[] = ['area', 'youtube', 'video', 'scout', 'day', 'checker', 'budget'];

const STEP_ICON: Record<TurnStep, ReactNode> = {
  router: <MessageSquareText />,
  concierge: <ClipboardList />,
  area: <MapIcon />,
  youtube: <SquarePlay />,
  video: <SquarePlay />,
  scout: <MapPin />,
  day: <CalendarClock />,
  checker: <ShieldCheck />,
  budget: <Wallet />,
  revise: <PencilLine />,
};

/**
 * 진행 표시(ChainOfThought) 단계 목록. 새 일정이면 정리한 조건 → 지역 묶기 → 서버가 알려 준 단계,
 * 아직 안 온 단계는 대기로 미리 보임. 실패한 단계는 서버가 한 번 더 부르므로 하는 중으로 보임.
 * finished면 답이 나온 뒤라 대기·하는 중 단계는 뺌(돌지 않은 단계).
 */
function chainSteps(c: Chain, finished: boolean): ChainOfThoughtStepData[] {
  const status = (l: StepLine | undefined): ChainOfThoughtStepData['status'] => (!l ? 'pending' : l.status === 'done' ? 'done' : 'running');
  const line = (step: TurnStep, st: ChainOfThoughtStepData['status']): ChainOfThoughtStepData => ({
    id: step,
    status: st,
    title: STEP_TEXT[step][st === 'done' ? 1 : st === 'pending' ? 2 : 0],
    icon: STEP_ICON[step],
  });
  const notes = c.notes.map((n, i): ChainOfThoughtStepData => ({ id: `note-${i}`, status: 'done', title: n, icon: <Info /> }));
  const p = c.progress;
  if (!p) {
    // 수정: 서버가 알려 준 단계만(일정 뒤 조건 정리는 길잡이 결과를 넣기만 해서 뺌)
    const ls = c.steps.filter((l) => l.step !== 'concierge');
    const out = ls.map((l) => line(l.step, finished ? 'done' : status(l)));
    if (!out.length && !finished) out.push(line('router', 'running'));
    return [...out, ...notes];
  }
  const seen = new Map(c.steps.map((l) => [l.step, l]));
  const conditions: ChainOfThoughtStepData = {
    id: 'conditions',
    status: 'done',
    title: '조건을 정리했어요',
    icon: STEP_ICON.concierge,
    detail: (
      <ul className="flex flex-col gap-0.5 pl-2 text-fg-secondary">
        <li>{p.summary}</li>
        {p.defaultsNote ? <li>말씀 안 하신 건 기본값으로: {p.defaultsNote}</li> : null}
        {c.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    ),
    detailOpen: !finished,
  };
  const out: ChainOfThoughtStepData[] = [conditions];
  for (const step of PLAN_ORDER) {
    const l = seen.get(step);
    if (step === 'area' && p.skeleton) {
      const sk = p.skeleton;
      const areas = new Set(sk.days.flatMap((d) => d.areas)).size;
      out.push({
        ...line('area', sk.unassigned.length ? 'warning' : 'done'),
        description: `${sk.days.length}일 · 지역 ${areas}곳`,
        detail: sk.unassigned.length ? <p className="pl-2 text-fg-secondary">꼭 갈 곳 중 못 넣은 곳: {sk.unassigned.join(', ')}</p> : undefined,
        detailOpen: true,
      });
      continue;
    }
    if (step === 'youtube' && !l) continue;
    if (step === 'video' && !l && !p.videos) continue;
    if (finished && !l) continue;
    out.push(line(step, finished ? 'done' : status(l)));
  }
  return out;
}

/** 끝난 뒤 접힌 요약 제목 */
function chainDoneTitle(c: Chain): string {
  const n = chainSteps(c, true).filter((s) => !s.id.startsWith('note-')).length;
  return c.progress ? `${n}단계로 일정을 짰어요` : `${n}단계로 일정을 고쳤어요`;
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

/** 기다린 초를 자기만 1초마다 다시 그려 children에 넘김. since가 0이면(기다리지 않음) 0초 */
function Ticking({ since, children }: { since: number; children: (elapsed: number) => ReactNode }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  return <>{children(since ? Math.max(0, (now - since) / 1000) : 0)}</>;
}

/** 늘 같은 함수인데 부르면 마지막으로 그린 때의 fn을 부름(memo된 결과 화면에 콜백을 넘길 때) */
function useStableEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

/** 서버가 돌려준 상태에서 내용이 같은 일정·조건·게이지는 앞 객체를 그대로 씀(JSON으로 새로 온 같은 일정에 결과 화면이 다시 그려지지 않게) */
function keepSame(prev: TripState, next: TripState): TripState {
  const same = <T,>(a: T, b: T): T => (a === b || JSON.stringify(a) === JSON.stringify(b) ? a : b);
  return { ...next, plan: same(prev.plan, next.plan), conditions: same(prev.conditions, next.conditions), gauge: same(prev.gauge, next.gauge) };
}
