import type { OpeningHours, Weekday } from './types';

/**
 * 영업시간 읽기와 확인 (WBS 2.4)
 * TourAPI 이용시간·쉬는 날은 사람이 쓴 글이라 모양이 제각각입니다. 확실히 읽히는 것만 시간표로 만들고,
 * 애매하면 원문만 남겨 "방문 전 확인"으로 보이게 합니다(틀린 시간표보다 낫습니다).
 */

const DAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

/** TourAPI 글에 섞인 <br>, &nbsp; 등을 정리 */
export function cleanTourText(s: string | null | undefined) {
  if (!s) return '';
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const TIME = String.raw`(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분)?)`;
const RANGE = new RegExp(String.raw`${TIME}\s*[~\-–—〜]\s*(?:익일|다음\s*날)?\s*${TIME}`, 'g');
const BREAK = new RegExp(String.raw`(?:브레이크\s*타임|break\s*time|휴게\s*시간|쉬는\s*시간)\s*[:：]?\s*\(?\s*${TIME}\s*[~\-–—〜]\s*${TIME}`, 'i');

function hhmm(h: string, m1?: string, m2?: string) {
  const H = Number(h);
  const M = Number(m1 ?? m2 ?? 0);
  if (!(H >= 0 && H <= 24 && M >= 0 && M < 60)) return null;
  return `${String(H).padStart(2, '0')}${String(M).padStart(2, '0')}`;
}

type Range = { open: string; close: string; index: number };

function ranges(text: string): Range[] {
  const out: Range[] = [];
  for (const m of text.matchAll(RANGE)) {
    const open = hhmm(m[1], m[2], m[3]);
    const close = hhmm(m[4], m[5], m[6]);
    if (open && close && open !== close) out.push({ open, close, index: m.index ?? 0 });
  }
  return out;
}

/** "매주 월요일", "화, 수요일 휴무" → [1], [2, 3]. "둘째 주 월요일"처럼 매주가 아닌 것은 빼고, 연중무휴면 [] */
export function parseClosedDays(text: string | null | undefined): Weekday[] | undefined {
  const t = cleanTourText(text);
  if (!t) return undefined;
  if (/연중\s*무휴|휴무\s*없음|무휴/.test(t)) return [];
  const days = new Set<Weekday>();
  for (const m of t.matchAll(/((?:[월화수목금토일]\s*[,·/、]\s*)*[월화수목금토일])\s*요일/g)) {
    const before = t.slice(Math.max(0, (m.index ?? 0) - 8), m.index ?? 0);
    if (/째|번째|격주|[0-9]\s*주/.test(before)) continue; // 매주가 아님
    for (const ch of m[1].replace(/[^월화수목금토일]/g, '')) days.add(DAYS.indexOf(ch as (typeof DAYS)[number]) as Weekday);
  }
  return days.size ? [...days].sort() : undefined;
}

/**
 * TourAPI 이용시간 글 + 쉬는 날 글 → 영업시간.
 * 한 가지 시간대(쉬는 시간 하나는 허용)만 있으면 쉬는 요일을 뺀 모든 요일에 적용합니다.
 * 계절별·요일별로 달라 시간대가 여러 개면 원문만 남깁니다.
 */
export function parseTourHours(useTime: string | null | undefined, restDate?: string | null): OpeningHours | null {
  const text = cleanTourText(useTime);
  const rest = cleanTourText(restDate);
  if (!text && !rest) return null;
  const textLines = [text, rest ? `쉬는 날: ${rest}` : ''].filter(Boolean);
  const closedDays = parseClosedDays(rest) ?? parseClosedDays(text.match(/(?:휴무|휴관|정기\s*휴일)[^\n]*/)?.[0]);

  if (/24\s*시간/.test(text) && !ranges(text).length) {
    return { periods: [], alwaysOpen: true, closedDays, text: textLines, source: 'tour_api' };
  }

  const br = BREAK.exec(text);
  const breakRange = br ? { open: hhmm(br[1], br[2], br[3]), close: hhmm(br[4], br[5], br[6]) } : null;
  // 쉬는 시간·마지막 주문처럼 영업 시간이 아닌 범위는 뺍니다.
  const main = ranges(text).filter((r) => !(breakRange && r.open === breakRange.open && r.close === breakRange.close));
  const distinct = [...new Map(main.map((r) => [`${r.open}-${r.close}`, r])).values()];
  if (distinct.length !== 1) return { periods: [], closedDays, text: textLines, source: 'tour_api' };

  const r = distinct[0];
  const open = r.open;
  const close = r.close === '2400' ? '0000' : r.close;
  const slots =
    breakRange?.open && breakRange.close && breakRange.open > open && (close < open || breakRange.close < close)
      ? [
          { open, close: breakRange.open },
          { open: breakRange.close, close },
        ]
      : [{ open, close }];
  const days = ALL_DAYS.filter((d) => !closedDays?.includes(d));
  return {
    periods: days.flatMap((day) => slots.map((s) => ({ day, ...s }))),
    closedDays,
    text: textLines,
    source: 'tour_api',
  };
}

const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(2));

export type OpenCheck = 'open' | 'closed' | 'unknown';

/**
 * 그 요일 그 시간대에 열려 있는지. 시각은 현지 시각 분(0~1440, 끝은 1440 넘어도 됨).
 * unknown이면 일정엔 넣되 화면에 "방문 전 확인".
 */
export function checkOpen(hours: OpeningHours | null | undefined, weekday: Weekday, startMin: number, endMin: number): OpenCheck {
  if (!hours) return 'unknown';
  if (hours.alwaysOpen) return hours.closedDays?.includes(weekday) ? 'closed' : 'open';
  if (hours.closedDays?.includes(weekday)) return 'closed';
  if (!hours.periods.length) return 'unknown';
  const prev = ((weekday + 6) % 7) as Weekday;
  for (const p of hours.periods) {
    const o = toMin(p.open);
    let c = toMin(p.close);
    if (c <= o) c += 1440; // 자정 넘김
    if (p.day === weekday && o <= startMin && endMin <= c) return 'open';
    // 전날 밤에 열어 오늘 새벽까지
    if (p.day === prev && c > 1440 && startMin + 1440 >= o && endMin + 1440 <= c) return 'open';
  }
  return 'closed';
}
