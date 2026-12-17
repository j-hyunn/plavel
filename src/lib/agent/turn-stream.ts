import { TURN_PING_MS, type TurnEvent, type TurnStep } from '@/lib/types/agent';
import type { TraceStep } from './harness';

/**
 * 진행 상황 스트리밍(WBS 3.11 하네스 4/4). 한 줄에 이벤트 하나(NDJSON).
 * 서버(만들기)와 화면(읽기)이 같이 쓰는 순수 모듈이라 server-only를 넣지 않음.
 */

const STEPS: readonly TurnStep[] = ['router', 'concierge', 'area', 'youtube', 'video', 'scout', 'day', 'checker', 'budget', 'revise'];

/** trace 한 줄("scout:done")을 진행 이벤트로. 단계 시작·끝·실패만 보내고 나머지(길잡이 결과 등)는 서버 로그에만 */
export function traceEvent(t: TraceStep): TurnEvent | null {
  const m = /^([a-z]+):(start|done|failed)$/.exec(t.step);
  if (!m || !STEPS.includes(m[1] as TurnStep)) return null;
  return { type: 'step', step: m[1] as TurnStep, status: m[2] as 'start' | 'done' | 'failed', at: Math.round(t.at) };
}

export function encodeEvent(e: TurnEvent): string {
  return `${JSON.stringify(e)}\n`;
}

/**
 * 차례 하나를 스트림으로. run은 중간 이벤트를 emit으로 흘리고 마지막 이벤트(result·error)를 돌려줌.
 * 화면이 끊겨도 run은 끝까지 돌림(AI 기록이 남아야 함). ping은 마지막 이벤트까지 pingMs마다.
 */
export function eventStream(run: (emit: (e: TurnEvent) => void) => Promise<TurnEvent>, opts: { pingMs?: number; now?: () => number } = {}): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const now = opts.now ?? Date.now;
  const started = now();
  let closed = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (e: TurnEvent) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(encodeEvent(e)));
        } catch {
          closed = true; // 화면이 끊김: 일은 계속
        }
      };
      timer = setInterval(() => send({ type: 'ping', at: now() - started }), opts.pingMs ?? TURN_PING_MS);
      // start가 기다리지 않게 돌림(중간 줄이 바로 나가도록)
      void run(send)
        .catch((): TurnEvent => ({ type: 'error', error: 'ai_failed', status: 500 }))
        .then((last) => {
          if (timer) clearInterval(timer);
          send(last);
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // 이미 닫힘
            }
          }
        });
    },
    cancel() {
      closed = true;
      if (timer) clearInterval(timer);
    },
  });
}

export type ReadTurnStreamResult = { ok: true; last: TurnEvent & { type: 'result' | 'error' } } | { ok: false; reason: 'idle' | 'cut' | 'aborted' };

/**
 * 화면 쪽: 스트림을 줄 단위로 읽어 이벤트마다 onEvent. idleMs 동안 아무 줄도 안 오면 끊긴 것으로 보고 멈춤(느린·끊긴 연결에서 화면이 멈추지 않게).
 * result·error 없이 끝나면 cut.
 */
export async function readTurnStream(body: ReadableStream<Uint8Array>, onEvent: (e: TurnEvent) => void, opts: { idleMs?: number; signal?: AbortSignal } = {}): Promise<ReadTurnStreamResult> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  const idleMs = opts.idleMs ?? TURN_PING_MS * 3;
  let buf = '';
  let idle: ReturnType<typeof setTimeout> | null = null;
  let idled = false;
  const arm = () => {
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => {
      idled = true;
      reader.cancel().catch(() => {});
    }, idleMs);
  };
  const onAbort = () => reader.cancel().catch(() => {});
  opts.signal?.addEventListener('abort', onAbort);
  arm();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      arm();
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let e: TurnEvent;
        try {
          e = JSON.parse(line) as TurnEvent;
        } catch {
          continue;
        }
        if (e.type === 'result' || e.type === 'error') return { ok: true, last: e };
        onEvent(e);
      }
    }
    return { ok: false, reason: idled ? 'idle' : opts.signal?.aborted ? 'aborted' : 'cut' };
  } catch {
    return { ok: false, reason: idled ? 'idle' : opts.signal?.aborted ? 'aborted' : 'cut' };
  } finally {
    if (idle) clearTimeout(idle);
    opts.signal?.removeEventListener('abort', onAbort);
    reader.cancel().catch(() => {});
  }
}
