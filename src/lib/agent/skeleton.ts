/**
 * 날짜별 지역 뼈대 (WBS 3.3). 전체 일정을 만들기 전에 "1일차 아사쿠사·우에노, 2일차 시부야"처럼 날짜별 지역만 먼저 보여 주고 확인받습니다.
 *
 * - 날짜, 요일, 그날 쓸 수 있는 시간(도착·출발 시각에서 공항·역 여유를 뺀 것), 이동만 하는 날은 **코드**가 정합니다(dayFrames).
 * - 날마다 어느 지역을 묶을지, 꼭 갈 곳을 어느 날에 넣을지, 숙소 지역은 **AI**가 제안합니다(skeleton-ai.ts).
 * - AI 답은 여기서 다시 맞춥니다(normalizeSkeleton): 날 수, 이동일은 비움, 꼭 갈 곳은 사용자가 말한 것만, 빠진 꼭 갈 곳 표시.
 * 장소 이름은 아직 확인 전이라 지역 이름만 다룹니다. 실제 장소는 일정 생성(3.4)에서 카카오·구글로 확인된 곳만 씁니다.
 * 브라우저에서도 씁니다. 서버 전용 코드를 넣지 마세요.
 */
import { intercityEstimate } from '@/lib/places/intercity';
import { addDays, daysBetween, needsFlight, weekdayKo, type TravelLeg, type TripConditions } from './conditions';

/** full: 하루 종일 · half: 반나절 · evening: 늦게 도착해 숙소·저녁만 · travel: 이동만(일정 없음) */
export type DayKind = 'full' | 'half' | 'evening' | 'travel';

export type DayFrame = {
  /** 1부터 */
  day: number;
  date: string;
  weekday: string;
  kind: DayKind;
  /** 일정을 시작·끝낼 수 있는 현지 시각("HH:MM"). travel이면 null */
  start: string | null;
  end: string | null;
  /** 시각을 몰라 추정했는지 */
  estimated: boolean;
  /** 화면에 보이는 한 줄. 예: "13:00부터 (간사이 11:30 도착)" */
  note: string;
};

export type SkeletonDay = DayFrame & {
  /** 그날 돌 지역(동네) 1~3곳. 이동일은 비어 있음 */
  areas: string[];
  /** 그날 넣을 꼭 갈 곳(사용자가 말한 것 중) */
  mustVisit: string[];
  /** 그날 한 줄 설명. 예: "전통 거리와 시장 먹거리" */
  theme: string;
};

export type TripSkeleton = {
  days: SkeletonDay[];
  /** 숙소 지역. 이미 잡았으면 그 위치 */
  lodging: { area: string; booked: boolean; reason: string } | null;
  /** 어느 날에도 못 넣은 꼭 갈 곳 */
  unassigned: string[];
};

/** AI가 돌려주는 모양(날짜·시간은 코드가 붙임) */
export type SkeletonDraft = {
  days: Array<{ day: number; areas: string[]; mustVisit: string[]; theme: string }>;
  lodgingArea: string | null;
  lodgingReason: string | null;
  reply: string;
};

// ── 시각 계산 ─────────────────────────────────────────────

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => {
  const c = Math.max(0, Math.min(m, 24 * 60 - 1));
  return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
};

/** 보통 날 일정 범위 */
const DAY_START = '09:00';
const DAY_END = '21:00';
/** 늦게 도착한 날 저녁·야식까지 */
const LATE_END = '23:00';

type Move = 'intl_flight' | 'domestic_flight' | 'ground' | 'car';

function moveOf(c: TripConditions): Move {
  if (needsFlight(c)) return c.destination?.isDomestic ? 'domestic_flight' : 'intl_flight';
  return c.intercityMode === 'car' ? 'car' : 'ground';
}

/** 도착 뒤·출발 전 여유(분). docs/test-scenarios.md 공통 기준 7 */
const ARRIVE_BUFFER: Record<Move, number> = { intl_flight: 90, domestic_flight: 60, ground: 30, car: 0 };
const DEPART_BUFFER: Record<Move, number> = { intl_flight: 180, domestic_flight: 90, ground: 30, car: 0 };

/**
 * 공항·역 ↔ 첫·마지막 장소 이동에 여유 시간 안에서 쓸 수 있는 몫(분). 나머지는 입국·탑승 수속 몫(3.7 검수 5번).
 * 예: 국제선 도착 여유 90분 = 입국 60분 + 이동 30분 → 공항에서 첫 장소까지 50분이면 첫 일정을 20분 늦춤.
 * 출발 여유 3시간 = 공항 2시간 전 도착 + 이동 60분 → 마지막 장소에서 공항까지 90분이면 일정을 30분 일찍 끝냄.
 */
const GATEWAY_ALLOW: Record<Move, { arrive: number; depart: number }> = {
  intl_flight: { arrive: 30, depart: 60 },
  domestic_flight: { arrive: 30, depart: 30 },
  ground: { arrive: 20, depart: 20 },
  car: { arrive: 0, depart: 0 },
};

/** 이 여행의 공항·역 종류와 이동 몫. car(자가용)는 공항·역이 없음 */
export function gatewayOf(c: TripConditions): { kind: 'airport' | 'station' | null; allow: { arrive: number; depart: number } } {
  const move = moveOf(c);
  return { kind: move === 'car' ? null : move === 'ground' ? 'station' : 'airport', allow: GATEWAY_ALLOW[move] };
}

/** 시각 없이 "저녁쯤"만 말했을 때 첫날 일정 시작 */
const ARRIVE_BY_TIME_OF_DAY = { dawn: '09:00', morning: '13:00', afternoon: '17:00', evening: '21:00', night: null } as const;
/** 시각 없이 마지막 날 떠나는 때만 말했을 때 일정 끝(그 전에 공항·역으로) */
const LEAVE_BY_TIME_OF_DAY = { dawn: null, morning: null, afternoon: '12:00', evening: '16:00', night: '18:00' } as const;

const placeName = (s: string | null | undefined, fallback: string) => (s?.trim() ? s.trim() : fallback);

/** 첫날 일정 시작 시각. null이면 그날은 이동만 */
function firstStart(c: TripConditions, move: Move): { start: string | null; estimated: boolean; note: string } {
  const leg: TravelLeg | null = c.outbound;
  const station = move === 'ground' ? '역' : move === 'car' ? '도착' : '공항';
  if (leg?.arriveTime) {
    const start = toTime(toMin(leg.arriveTime) + ARRIVE_BUFFER[move]);
    return { start, estimated: false, note: `${placeName(leg.to, station)} ${leg.arriveTime} 도착` };
  }
  if (leg?.departTime && move === 'ground' && c.destination) {
    // 서울에서 KTX·버스로 출발한 시각 + 표의 대표 소요시간
    const est = intercityEstimate('서울', c.destination.city);
    const route = c.intercityMode === 'express_bus' ? est.bus ?? est.ktx : est.ktx ?? est.bus;
    if (route) {
      const arrive = toMin(leg.departTime) + route.durationMin;
      return { start: toTime(arrive + ARRIVE_BUFFER.ground), estimated: true, note: `${leg.departTime} 출발, ${route.to} 약 ${toTime(arrive)} 도착` };
    }
  }
  if (leg?.departTime && move === 'domestic_flight') {
    return { start: toTime(toMin(leg.departTime) + 70 + ARRIVE_BUFFER[move]), estimated: true, note: `${leg.departTime} 출발` };
  }
  if (leg?.timeOfDay) {
    const start = ARRIVE_BY_TIME_OF_DAY[leg.timeOfDay];
    const word = { dawn: '새벽', morning: '오전', afternoon: '오후', evening: '저녁', night: '밤' }[leg.timeOfDay];
    return { start, estimated: true, note: `${word} 출발` };
  }
  // 시각을 전혀 모름: 해외 항공은 오전 비행기 기준, 국내는 오전 출발 기준
  if (move === 'intl_flight') return { start: '14:00', estimated: true, note: '오전 비행기 기준' };
  return { start: move === 'domestic_flight' ? '11:00' : '12:00', estimated: true, note: '오전 출발 기준' };
}

/** 마지막 날 일정 끝 시각. null이면 그날은 이동만 */
function lastEnd(c: TripConditions, move: Move): { end: string | null; estimated: boolean; note: string } {
  const leg = c.inbound;
  const station = move === 'ground' ? '역' : '공항';
  if (leg?.departTime) {
    return { end: toTime(toMin(leg.departTime) - DEPART_BUFFER[move]), estimated: false, note: `${placeName(leg.from, station)} ${leg.departTime} 출발` };
  }
  if (leg?.timeOfDay) {
    const word = { dawn: '새벽', morning: '오전', afternoon: '오후', evening: '저녁', night: '밤' }[leg.timeOfDay];
    const base = LEAVE_BY_TIME_OF_DAY[leg.timeOfDay];
    // 기차·버스는 공항보다 덜 일찍 가도 됨
    const end = base && move === 'ground' ? toTime(toMin(base) + 90) : base;
    return { end, estimated: true, note: `${word} 출발` };
  }
  if (move === 'intl_flight') return { end: '12:00', estimated: true, note: '오후 비행기 기준' };
  if (move === 'car') return { end: '16:00', estimated: true, note: '저녁 전 출발 기준' };
  return { end: '17:00', estimated: true, note: '저녁 출발 기준' };
}

function kindOf(start: string | null, end: string | null): DayKind {
  if (!start || !end) return 'travel';
  const span = toMin(end) - toMin(start);
  if (span < 120) return 'travel';
  return span >= 9 * 60 ? 'full' : 'half';
}

/**
 * 날마다 쓸 수 있는 시간. 첫날은 도착 시각, 마지막 날은 출발 시각으로 정하고, 나머지는 하루 종일.
 * 밤 비행기 여행(3박 5일처럼 박수가 날수-2)은 첫날 밤 출발·마지막 날 새벽 도착이라 두 날 모두 이동만입니다.
 */
export function dayFrames(c: TripConditions): DayFrame[] {
  if (!c.startDate || !c.endDate || c.endDate < c.startDate) return [];
  const span = daysBetween(c.startDate, c.endDate) + 1;
  const move = moveOf(c);
  const overnightFlight = move === 'intl_flight' && c.nights !== null && c.nights <= span - 2;

  const first = overnightFlight && !c.outbound?.arriveTime
    ? { start: null, estimated: true, note: '밤 비행기로 출발' }
    : firstStart(c, move);
  const last = overnightFlight && !c.inbound?.departTime ? { end: null, estimated: true, note: '새벽 비행기로 돌아옴' } : lastEnd(c, move);

  return Array.from({ length: span }, (_, i) => {
    const date = addDays(c.startDate!, i);
    const isFirst = i === 0;
    const isLast = i === span - 1;
    // 밤 비행기로 떠난 다음 날은 새벽 도착이라 오전부터, 새벽에 떠나는 전날은 밤까지(공항으로)
    let start: string | null = overnightFlight && i === 1 && !c.outbound?.arriveTime ? '10:00' : DAY_START;
    let end: string | null = overnightFlight && i === span - 2 && !c.inbound?.departTime ? '22:00' : DAY_END;
    let estimated = false;
    const notes: string[] = [];
    if (isFirst) {
      start = first.start;
      estimated ||= first.estimated;
      notes.push(first.note);
    }
    if (isLast) {
      end = last.end;
      estimated ||= last.estimated;
      notes.push(last.note);
    }
    if (overnightFlight && i === 1 && !c.outbound?.arriveTime) notes.push('새벽 도착');
    if (overnightFlight && i === span - 2 && !c.inbound?.departTime) notes.push('밤에 공항으로');

    let kind = kindOf(start, end);
    // 늦게 도착한 첫날: 숙소 이동과 늦은 저녁 정도
    if (isFirst && !isLast && start && toMin(start) >= toMin('17:00') && toMin(start) < toMin(LATE_END)) {
      kind = 'evening';
      end = LATE_END;
    }
    if (kind === 'travel') {
      start = null;
      end = null;
    }
    const time = kind === 'travel' ? '이동만' : isFirst && !isLast ? `${start}부터` : isLast && !isFirst ? `${end}까지` : `${start}~${end}`;
    const note = [time, notes.length ? `(${notes.join(', ')})` : ''].filter(Boolean).join(' ');
    return { day: i + 1, date, weekday: weekdayKo(date), kind, start, end, estimated, note };
  });
}

// ── AI 답 맞추기 ──────────────────────────────────────────

const clean = (xs: unknown, max: number) =>
  (Array.isArray(xs) ? xs : []).filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean).slice(0, max);

/** 꼭 갈 곳 이름이 같은지(띄어쓰기·"박물관" 같은 꼬리 차이는 봐줌) */
function sameMustVisit(a: string, b: string): boolean {
  const n = (s: string) => s.replace(/\s/g, '').toLowerCase();
  return n(a) === n(b) || n(a).includes(n(b)) || n(b).includes(n(a));
}

export class SkeletonShapeError extends Error {}

/**
 * 지역 이름 다듬기. AI가 가끔 로마자 소문자로 씀("motobu", "datong", "latin 지구", 3.7 검수 9번).
 * 한국어로 바꿀 사전은 없으니 프롬프트로 막고, 그래도 오면 로마자 낱말 첫 글자만 대문자로(Motobu, Latin 지구)
 */
export const tidyArea = (a: string) => a.trim().replace(/\b[a-z][a-z'-]*/g, (w) => w[0].toUpperCase() + w.slice(1));

/**
 * AI 초안에 코드가 정한 날짜·시간을 붙이고 규칙에 맞춥니다.
 * - 날 수가 다르거나 일정이 있어야 하는 날에 지역이 비면 실패(SkeletonShapeError)
 * - 이동일은 지역·꼭 갈 곳을 비움
 * - 꼭 갈 곳은 사용자가 말한 것만, 한 번씩만. 못 넣은 것은 unassigned
 * - 숙소를 이미 잡았으면 그 위치가 숙소 지역
 */
export function normalizeSkeleton(draft: SkeletonDraft, frames: DayFrame[], c: TripConditions): TripSkeleton {
  const byDay = new Map((Array.isArray(draft.days) ? draft.days : []).map((d) => [Number(d?.day), d]));
  const used = new Set<string>();
  const days: SkeletonDay[] = frames.map((f) => {
    const d = byDay.get(f.day);
    if (f.kind === 'travel') return { ...f, areas: [], mustVisit: [], theme: typeof d?.theme === 'string' && d.theme.trim() ? d.theme.trim() : '이동' };
    const areas = clean(d?.areas, 3).map(tidyArea);
    if (!areas.length) throw new SkeletonShapeError(`${f.day}일차 지역이 비었습니다`);
    const mustVisit: string[] = [];
    for (const m of clean(d?.mustVisit, 5)) {
      const own = c.mustVisit.find((x) => sameMustVisit(x, m));
      if (own && !used.has(own)) {
        used.add(own);
        mustVisit.push(own);
      }
    }
    return { ...f, areas, mustVisit, theme: typeof d?.theme === 'string' ? d.theme.trim().slice(0, 60) : '' };
  });

  // 꼭 갈 곳을 지역 이름으로 넣었을 수도 있음(예: 교토를 areas에)
  for (const m of c.mustVisit) {
    if (used.has(m)) continue;
    const day = days.find((d) => d.kind !== 'travel' && d.areas.some((a) => sameMustVisit(a, m)));
    if (day) {
      day.mustVisit.push(m);
      used.add(m);
    }
  }

  const booked = c.lodging?.booked && c.lodging.area;
  const lodging = booked
    ? { area: c.lodging!.area!, booked: true, reason: '이미 잡은 숙소' }
    : draft.lodgingArea?.trim()
      ? { area: draft.lodgingArea.trim(), booked: false, reason: draft.lodgingReason?.trim() ?? '' }
      : null;

  return { days, lodging, unassigned: c.mustVisit.filter((m) => !used.has(m)) };
}

/** 이전 뼈대와 비교해 바뀐 날(수정 요청 뒤 화면에서 표시) */
export function changedDays(before: TripSkeleton | null | undefined, after: TripSkeleton): number[] {
  if (!before) return [];
  const key = (d: SkeletonDay | undefined) => (d ? JSON.stringify([d.areas, d.mustVisit, d.theme]) : '');
  return after.days.filter((d) => key(before.days.find((b) => b.day === d.day)) !== key(d)).map((d) => d.day);
}

/** 화면·AI 프롬프트에 쓰는 한 줄. 예: "1일차 3/4(목) 아사쿠사·우에노" */
export function dayLine(d: SkeletonDay): string {
  const md = `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))}(${d.weekday})`;
  return `${d.day}일차 ${md} ${d.kind === 'travel' ? '이동' : d.areas.join('·')}`;
}

/** 화면이 보낸 뼈대를 믿을 수 있는 모양으로 읽습니다. 모양이 틀리면 null(새로 제안) */
export function readSkeleton(value: unknown): TripSkeleton | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<TripSkeleton>;
  if (!Array.isArray(v.days) || !v.days.length || v.days.length > 15) return null;
  const days: SkeletonDay[] = [];
  for (const raw of v.days as unknown[]) {
    const d = raw as Partial<SkeletonDay>;
    if (!d || typeof d.day !== 'number' || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return null;
    const kind: DayKind = d.kind === 'full' || d.kind === 'half' || d.kind === 'evening' ? d.kind : 'travel';
    days.push({
      day: d.day,
      date: d.date,
      weekday: weekdayKo(d.date),
      kind,
      start: typeof d.start === 'string' ? d.start : null,
      end: typeof d.end === 'string' ? d.end : null,
      estimated: Boolean(d.estimated),
      note: typeof d.note === 'string' ? d.note.slice(0, 120) : '',
      areas: clean(d.areas, 3).map((s) => s.slice(0, 40)),
      mustVisit: clean(d.mustVisit, 5).map((s) => s.slice(0, 40)),
      theme: typeof d.theme === 'string' ? d.theme.slice(0, 60) : '',
    });
  }
  const l = v.lodging;
  const lodging = l && typeof l.area === 'string' ? { area: l.area.slice(0, 40), booked: Boolean(l.booked), reason: typeof l.reason === 'string' ? l.reason.slice(0, 120) : '' } : null;
  return { days, lodging, unassigned: clean(v.unassigned, 10) };
}
