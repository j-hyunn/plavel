/**
 * 조건 대화 한 차례 (WBS 3.2). 사용자가 글을 쓰면 AI로 조건을 뽑고, 칩을 고르면 코드로만 반영한 뒤 다음 질문을 정합니다.
 * AI 호출은 밖에서 넣어 줘(extract) 테스트에서 네트워크 없이 돌립니다.
 */
import { emptyConditions, mergeConditions, normalizeConditions, todayKst, type TripConditions } from './conditions';
import { advance, applyChipAnswers, type ChipAnswers, type QuestionId, type TurnResult } from './questions';

export type TurnInput = {
  /** 지금까지 조건. 첫 말이면 비움 */
  conditions?: TripConditions | null;
  asked?: QuestionId[];
  /** 사용자가 쓴 글 */
  message?: string | null;
  /** 칩 답 */
  answers?: ChipAnswers | null;
  /** 바로 앞에 AI가 한 질문(글로 답했을 때 AI가 무엇에 대한 답인지 알게) */
  lastQuestion?: string | null;
  today?: string;
};

export type Extractor = (args: { message: string; conditions: TripConditions; lastQuestion?: string | null; today: string }) => Promise<Partial<TripConditions>>;

export async function runTurn(input: TurnInput, extract: Extractor): Promise<TurnResult> {
  const today = input.today ?? todayKst();
  let c = normalizeConditions(input.conditions ?? emptyConditions(), today);
  if (input.answers && Object.keys(input.answers).length) c = applyChipAnswers(c, input.answers, today);
  const message = input.message?.trim();
  if (message) {
    const patch = await extract({ message, conditions: c, lastQuestion: input.lastQuestion, today });
    c = normalizeConditions(mergeConditions(c, patch), today);
  }
  return advance(c, input.asked ?? []);
}
