import 'server-only';
import { chatAi, type ChatAi } from './ai';
import { easyPace, formatWon, type TripConditions } from './conditions';
import { aiJson, type AiUsage } from './llm';
import { changedDays, dayFrames, dayLine, normalizeSkeleton, type DayFrame, type SkeletonDraft, type TripSkeleton } from './skeleton';

/**
 * 날짜별 지역 뼈대를 AI로 제안·수정합니다 (WBS 3.3). 목표는 10초 안.
 * 날짜·시간·이동일은 코드(dayFrames)가 정해 AI에 주고, AI는 날마다 지역·꼭 갈 곳·숙소 지역만 고릅니다.
 * 결과는 normalizeSkeleton으로 다시 맞춥니다.
 */

const str = { type: 'string' };
const strList = { type: 'array', items: str };
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

export const SKELETON_SCHEMA = obj({
  days: { type: 'array', items: obj({ day: { type: 'integer' }, areas: strList, mustVisit: strList, theme: str }) },
  lodgingArea: { type: ['string', 'null'] },
  lodgingReason: { type: ['string', 'null'] },
  reply: str,
});

const RULES = `너는 여행 계획 서비스의 "날짜별 지역 뼈대" 단계야. 전체 일정을 짜기 전에 날마다 어느 지역(동네)을 돌지만 정해 JSON으로 돌려줘.
- 날짜, 요일, 그날 쓸 수 있는 시간, 이동만 하는 날은 이미 정해져 있어. 날 수와 day 번호를 그대로 지켜.
- areas: 그 도시의 실제 지역·동네 이름(한국어 표기, 예: 아사쿠사, 우에노, 해운대, 마레 지구). 영어·로마자로 쓰지 마(motobu → 모토부, datong → 다퉁, latin quarter → 라탱 지구). 서로 가까운 곳끼리 하루에 묶고, 하루 이동이 짧게. full은 2~3곳, half는 1~2곳, evening은 숙소 근처 1곳. travel(이동만)인 날은 areas·mustVisit 모두 [].
- 같은 지역을 여러 날 되풀이하지 마(숙소 주변 저녁은 괜찮음). 여러 날이면 날마다 성격이 다르게.
- 식당·가게·호텔 같은 개별 장소 이름은 쓰지 마. 장소는 다음 단계에서 지도 데이터로 확인해 고른다. 사용자가 말한 "꼭 갈 곳"만 mustVisit에 그대로 적어.
- 꼭 갈 곳은 하나도 빠짐없이 한 날씩 넣어. 아는 정기 휴관일(예: 루브르 화요일, 오르세 월요일)이 있으면 그 요일을 피해. 근교 도시(예: 오사카에서 교토)는 하루를 통째로 써.
- 아이·부모님 동반이거나 걷기 low면 하루 지역을 1~2곳으로 줄여. 렌터카면 먼 지역도 되지만 하루 이동 합계가 1시간 30분을 넘지 않게 묶어.
- theme: 그날 성격을 15자 안팎 한국어로(예: "전통 거리와 시장 먹거리").
- lodgingArea: 숙소로 좋은 지역 하나와 lodgingReason 한 문장(40자 안팎, 교통·동선 이유). 숙소를 이미 잡았으면 그 지역을 그대로 적어.
- 숙소 위치와 먼 지역: 숙소에서 차·전철로 1시간 넘는 지역(예: 오키나와 나하에서 북부 츄라우미 수족관 1시간 40분, 제주시에서 서귀포)은 하루에 몰고, 숙소는 그 지역과 다른 날 지역의 가운데(예: 오키나와 중부 온나손·차탄)에 둬. 숙소에서 그날 지역까지 가는 시간도 하루 이동에 든다고 생각해(아이·부모님 동반은 하루 1시간 30분까지). 숙소를 잡지 않았으면 lodgingReason에 이 판단(예: "북부 수족관과 남부 나하 사이라 이동이 짧아요")을 적어.
- reply: 사용자에게 할 말 1~2문장. 해요체, 짧고 다정하게, 느낌표 아껴서. 처음 제안이면 묶은 기준을, 수정이면 무엇을 바꿨는지 말해. 날짜·시각을 말할 땐 "날마다 정해진 것"에 적힌 값만 써.
- 수정 요청이 날짜·인원·예산처럼 조건을 바꾸는 말이면 뼈대는 그대로 두고, reply로 위 조건 요약 바를 눌러 조건을 바꿔 달라고 말해. 그 밖의 요청은 최대한 반영하되 위 규칙(날 수, 이동일, 꼭 갈 곳)은 지켜.`;

const KIND_TEXT: Record<DayFrame['kind'], string> = { full: 'full(하루 종일)', half: 'half(반나절)', evening: 'evening(숙소·저녁만)', travel: 'travel(이동만)' };

function conditionLines(c: TripConditions): string[] {
  const people = [
    `${c.travelers ?? 2}명`,
    c.children.length ? `아이 ${c.children.map((a) => (a < 0 ? '나이 모름' : `${a}살`)).join('·')}` : null,
    c.seniors ? `60대 이상 ${c.seniors}명` : null,
    c.companion,
  ].filter(Boolean);
  const budget = c.budget?.perPerson ? `1인 ${formatWon(c.budget.perPerson)}` : '정하지 않음';
  const lodging = c.lodging?.booked ? `이미 잡음(${c.lodging.area})` : [c.lodging?.area && `원하는 지역 ${c.lodging.area}`, c.lodging?.style].filter(Boolean).join(', ') || '아직';
  return [
    `도시: ${c.destination?.city}(${c.destination?.country})`,
    `인원: ${people.join(', ')}`,
    `걷기: ${c.walking ?? 'normal'}${easyPace(c) ? '(덜 걷는 일정)' : ''}`,
    `관심사: ${c.interests.join(', ') || '없음'}`,
    `꼭 갈 곳: ${c.mustVisit.join(', ') || '없음'}`,
    `숙소: ${lodging}`,
    `현지 이동: ${c.localTransport ?? 'transit'}`,
    `예산: ${budget}`,
    c.notes.length ? `메모: ${c.notes.join(' / ')}` : null,
  ].filter((x): x is string => Boolean(x));
}

function frameLines(frames: DayFrame[]): string[] {
  return frames.map((f) => `${f.day}일차 ${f.date}(${f.weekday}) ${KIND_TEXT[f.kind]} ${f.note}`);
}

function skeletonLines(s: TripSkeleton): string[] {
  return [
    ...s.days.map((d) => `${dayLine(d)}${d.mustVisit.length ? ` [꼭 갈 곳 ${d.mustVisit.join(', ')}]` : ''}${d.theme ? ` - ${d.theme}` : ''}`),
    s.lodging ? `숙소 지역: ${s.lodging.area}` : '숙소 지역: 없음',
  ];
}

export function buildSkeletonPrompt(c: TripConditions, frames: DayFrame[], revise?: { skeleton: TripSkeleton; message: string }) {
  const user = [
    '여행 조건',
    ...conditionLines(c),
    '',
    '날마다 정해진 것',
    ...frameLines(frames),
    ...(revise ? ['', '지금 뼈대', ...skeletonLines(revise.skeleton), '', `사용자의 수정 요청: ${revise.message}`] : []),
  ].join('\n');
  return { system: RULES, user };
}

export type SkeletonResult = {
  skeleton: TripSkeleton;
  reply: string;
  /** 수정 뒤 바뀐 날(처음 제안이면 빈 목록) */
  changed: number[];
  usage: AiUsage;
};

/** 조건이 모자라 뼈대를 만들 수 없음(목적지·날짜 없음). API는 400 */
export class SkeletonInputError extends Error {}

/**
 * 뼈대 제안(revise 없음) 또는 수정. 지금 뼈대의 날짜가 조건과 맞지 않으면(조건을 바꿈) 새로 제안합니다.
 */
export async function proposeSkeleton(
  c: TripConditions,
  opts: { revise?: { skeleton: TripSkeleton; message: string } | null; ai?: ChatAi; timeoutMs?: number } = {},
): Promise<SkeletonResult> {
  if (!c.destination) throw new SkeletonInputError('destination');
  const frames = dayFrames(c);
  if (!frames.length) throw new SkeletonInputError('dates');
  if (frames.length > 15) throw new SkeletonInputError('too_long');

  const sameDates = opts.revise
    && opts.revise.skeleton.days.length === frames.length
    && opts.revise.skeleton.days.every((d, i) => d.date === frames[i].date);
  const revise = sameDates ? opts.revise! : undefined;

  const { system, user } = buildSkeletonPrompt(c, frames, revise);
  const { data, usage } = await aiJson<SkeletonDraft>(
    { name: 'trip_skeleton', system, user, schema: SKELETON_SCHEMA, maxTokens: 2000, timeoutMs: opts.timeoutMs ?? 20_000 },
    opts.ai ?? chatAi(),
  );
  const skeleton = normalizeSkeleton(data, frames, c);
  return {
    skeleton,
    reply: typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : '날짜별로 이렇게 묶어 봤어요.',
    changed: changedDays(revise?.skeleton, skeleton),
    usage,
  };
}
