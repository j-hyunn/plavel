import type { AiPurpose } from '@/lib/billing/ai-cost';
import type { CostCapHit } from '@/lib/billing/cost-cap';
import type { ChatAi } from './ai';
import type { AiUsage } from './llm';

/**
 * 에이전트 하네스의 계약 (WBS 3.8, 설계 docs/service/dev/harness.md "역할별 에이전트").
 * 모든 단계(에이전트)는 `run(input, ctx)` 한 모양이고, AI 기록·비용 상한·시간 제한은 `AgentContext` 한곳에 모입니다.
 * 순수 모듈(네트워크·DB 없음). 기록은 `@/lib/billing/ai-log`의 `logSpent`, 차례 열기는 `startTurn`.
 */

/** 역할 이름(설계안의 7개). AI를 부르는 건 router·area·day·checker */
export type AgentName =
  | 'router' // 길잡이: 일정 전엔 조건 조각을 뽑고(조건 이해), 일정 뒤엔 말 하나를 가름(의도·조건 변경분·고칠 날, router.ts)
  | 'concierge' // 대화: 칩 답 반영·다음 질문·기본값
  | 'area' // 지역 설계: 날짜별 지역 뼈대
  | 'scout' // 장소 수집: 실제 장소 후보 + 공항·역·숙소
  | 'day' // 일정 작성: 후보 번호로 날마다 순서·시각
  | 'checker' // 검수: 검증 → 문제 난 날만 1번 다시 짜기 → 코드 수정
  | 'budget' // 예산: 1인 추정 + 줄일 방법
  | 'swap'; // 다른 곳으로 바꾸기(4.8): 한 칸을 근처 같은 종류로, AI 없음

export type Agent<I, O> = {
  name: AgentName;
  run(input: I, ctx: AgentContext): Promise<O>;
};

/** 쓴 AI 호출 하나. 목적은 쓴 때의 ctx.purpose(따로 주면 그것) */
export type Spent = { agent: AgentName | null; purpose: AiPurpose; usage: AiUsage };
export type TraceStep = { step: string; at: number; data?: unknown };

export type AgentContext = {
  /** 공급자·모델(ai.ts). 에이전트는 aiJson에 이것만 넘김. 한 차례 안에서 단계마다 바꿀 수 있음(조건·뼈대 chatAi, 일정 planAi) */
  ai: ChatAi;
  userId: string | null;
  /** 여행 행. 일정 생성은 끝난 뒤에 생겨서 기록 전에 채움 */
  tripId: string | null;
  /**
   * 지금 단계의 ai_calls.purpose. spend는 쓴 때의 값을 붙이므로 단계를 바꿀 때 먼저 바꿈. 실패 줄도 이 값.
   * 기록의 목적은 지금 화면·게이지·문서가 쓰는 이름 그대로 두고, 어느 에이전트가 썼는지는 trace에 남깁니다.
   */
  purpose: AiPurpose;
  /** 이번 차례가 끝나야 할 시각(ms, Date.now() 기준) */
  deadline: number;
  /** 차례를 열 때 확인한 비용 상한(걸렸으면 그 이름). 멈추는 동작은 6.6 */
  capHit: CostCapHit | null;
  /** 쓴 AI 호출을 모음. 기록은 차례 끝에 한 번(logSpent) */
  spend(usage: AiUsage | AiUsage[] | null | undefined, from?: { agent?: AgentName; purpose?: AiPurpose }): void;
  /** 단계별 시각·결과(서버 로그·진행 상황 스트리밍) */
  trace(step: string, data?: unknown): void;
  /** 지금까지 쓴 호출(목적을 주면 그 목적만) */
  spent(purpose?: AiPurpose): AiUsage[];
  /** 기록 줄(에이전트·목적 포함) */
  readonly ledger: readonly Spent[];
  readonly steps: readonly TraceStep[];
  /** deadline까지 남은 시간(ms, 0 이상) */
  remainingMs(): number;
};

export type ContextInit = {
  ai: ChatAi;
  purpose: AiPurpose;
  userId?: string | null;
  tripId?: string | null;
  /** 이번 차례에 쓸 시간(ms). 기본 90초(test-scenarios 공통 기준 3) */
  budgetMs?: number;
  capHit?: CostCapHit | null;
  now?: () => number;
  /** trace 한 줄마다 부름(진행 상황 스트리밍, 3.11). 여기서 난 오류는 차례를 멈추지 않음 */
  onTrace?: (step: TraceStep) => void;
};

export const TURN_BUDGET_MS = 90_000;

export function createAgentContext(init: ContextInit): AgentContext {
  const now = init.now ?? Date.now;
  const started = now();
  const ledger: Spent[] = [];
  const steps: TraceStep[] = [];
  const ctx: AgentContext = {
    ai: init.ai,
    userId: init.userId ?? null,
    tripId: init.tripId ?? null,
    purpose: init.purpose,
    deadline: started + (init.budgetMs ?? TURN_BUDGET_MS),
    capHit: init.capHit ?? null,
    spend(usage, from = {}) {
      const list = usage == null ? [] : Array.isArray(usage) ? usage : [usage];
      for (const u of list) ledger.push({ agent: from.agent ?? null, purpose: from.purpose ?? ctx.purpose, usage: u });
    },
    trace(step, data) {
      const line: TraceStep = { step, at: now() - started, ...(data === undefined ? {} : { data }) };
      steps.push(line);
      try {
        init.onTrace?.(line);
      } catch {
        // 화면 연결이 끊겨도 일은 끝까지(기록까지) 함
      }
    },
    spent(purpose) {
      return ledger.filter((s) => !purpose || s.purpose === purpose).map((s) => s.usage);
    },
    ledger,
    steps,
    remainingMs() {
      return Math.max(0, ctx.deadline - now());
    },
  };
  return ctx;
}

/** 에이전트 하나를 부르고 시작·끝을 trace에 남김 */
export async function runAgent<I, O>(agent: Agent<I, O>, input: I, ctx: AgentContext): Promise<O> {
  ctx.trace(`${agent.name}:start`);
  try {
    const out = await agent.run(input, ctx);
    ctx.trace(`${agent.name}:done`);
    return out;
  } catch (e) {
    ctx.trace(`${agent.name}:failed`, String(e instanceof Error ? e.message : e).slice(0, 200));
    throw e;
  }
}

/** 기록 줄을 목적별로 묶음(같은 목적은 쓴 순서대로) */
export function spentByPurpose(ctx: Pick<AgentContext, 'ledger' | 'purpose'>): Array<{ purpose: AiPurpose; usage: AiUsage[] }> {
  const groups = new Map<AiPurpose, AiUsage[]>();
  for (const s of ctx.ledger) {
    const p = s.purpose;
    groups.set(p, [...(groups.get(p) ?? []), s.usage]);
  }
  return [...groups].map(([purpose, usage]) => ({ purpose, usage }));
}
