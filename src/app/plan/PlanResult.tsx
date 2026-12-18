'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { BedDouble, Bus, Car, CirclePlay, Footprints, Plane, Star, TrainFront } from 'lucide-react';
import { Badge, Button, DayTabs, Notice, PlaceCard, TIMELINE_COLS, WeatherIcon } from '@/components';
import { cn } from '@/lib/utils';
import { formatWon } from '@/lib/agent/conditions';
import { hoursText, legLabel, type AnchorLeg, type PlanItem, type PlanLeg, type TripPlan } from '@/lib/agent/plan';
import { EXCHANGE_ATTRIBUTION } from '@/lib/exchange-parse';
import { isWetDay, weatherText, type DailyWeather } from '@/lib/weather/types';
import type { TripView } from './TripResult';
import { isDesktop } from '@/lib/layout';

/**
 * 결과 화면의 일정 탭(WBS 4.3). 날짜 탭(예보가 있는 날은 날씨 아이콘) + 그날 지역·날씨 + 시간순 장소 카드 + 이동 구간.
 * 비·눈 소식이 있는 날은 "실내로 바꾸기" 안내(누르면 대화 수정으로 보냄). 카드를 누르면 장소 상세(4.8, PlaceDetailPanel)가 열림.
 * 코드 검증(3.5)에서 남은 문제는 그날 아래에, 예산 합계·초과 경고는 맨 아래에 보입니다(예산 표는 4.4 예산 탭).
 */
const LEG_ICON = { walk: Footprints, transit: Bus, drive: Car } as const;

function Leg({ leg }: { leg: PlanLeg }) {
  const Icon = LEG_ICON[leg.mode];
  return (
    <>
      <Icon />
      {legLabel(leg)}
      {leg.fare?.estimated ? <span className="ml-1 text-fg-tertiary">· {leg.fare.amount.toLocaleString('ko-KR')} {leg.fare.currency} 추정</span> : null}
      {leg.durationMin > 60 ? <span className="ml-1 font-semibold text-warning-fg">· 이동이 길어요</span> : null}
    </>
  );
}

/** 그날 시작·끝 기준점(공항·역·숙소) 줄. 숙소는 숙소 지역 가운데까지의 대략값("약"은 legLabel이 붙임) */
function AnchorRow({ anchor, side }: { anchor: AnchorLeg; side: 'from' | 'to' }) {
  const Icon = anchor.kind === 'lodging' ? BedDouble : /공항|airport/i.test(anchor.name) ? Plane : TrainFront;
  // 일정 카드와 같은 타임라인 칸: 가운데 점 자리에 공항·역·숙소 아이콘, 오른쪽에 이름과 이동
  return (
    <div className={TIMELINE_COLS}>
      <span />
      <div className="flex flex-col items-center">
        <span className={cn('h-2 w-0 border-l border-dashed', side === 'to' && 'border-line')} aria-hidden />
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-fg-secondary [&_svg]:size-4">
          <Icon />
        </span>
        <span className={cn('w-0 flex-1 border-l border-dashed', side === 'from' && 'border-line')} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-col gap-1 px-3 py-2">
        <span className="text-label text-fg-secondary">{side === 'from' ? `${anchor.name}에서 출발` : `${anchor.name}까지`}</span>
        <span className="flex flex-wrap items-center gap-x-1 text-caption text-fg-tertiary [&_svg]:size-3.5">
          <Leg leg={anchor.leg} />
        </span>
        {anchor.tip ? <span className="text-caption text-fg-secondary">{anchor.tip}</span> : null}
      </div>
    </div>
  );
}

/** 장소 카드·상세에 함께 붙는 배지: 꼭 갈 곳, 영상, 영업시간 확인 */
export function PlaceBadges({ item: it }: { item: PlanItem }) {
  return (
    <>
      {it.mustVisit ? (
        <Badge tone="accent">
          <Star fill="currentColor" />꼭 갈 곳
        </Badge>
      ) : null}
      {it.youtube ? (
        <Badge tone="primary">
          <CirclePlay />
          {it.youtube.userVideo ? '넣은 영상' : `영상 ${it.youtube.mentions}개`}
        </Badge>
      ) : null}
      {it.hours === 'closed' ? <Badge tone="danger">영업시간 확인 필요</Badge> : it.hours === 'unknown' ? <Badge tone="outline">방문 전 확인</Badge> : null}
    </>
  );
}

/** "실내로 바꾸기"가 대화로 보내는 말. 길잡이가 그날 수정으로 가름 */
export const indoorRequest = (day: number, w: DailyWeather) => `${day}일차에 ${w.label} 소식이 있어요. 그날 야외 장소를 실내 위주로 바꿔 줘.`;

/** 일정 카드 자리 id. 지도 핀을 누르면 이 카드로 스크롤 */
export const placeCardId = (candidateId: string) => `place-${candidateId}`;

/**
 * changed: 수정으로 바뀐 날. 날짜 탭에 "바뀜"을 붙임(처음 펼칠 날은 useTripView가 고름).
 * view: 고른 날·장소(지도와 함께 봄). 카드를 누르면 지도에서 그 핀을 고르고 장소 상세(바텀시트·사이드 패널)가 열림.
 * header: 날짜 탭 위에 함께 붙어 있을 것(결과 탭). 둘이 한 덩어리로 목록 맨 위에 붙어(sticky) 스크롤해도 보임
 * onEdit: 대화로 수정 요청 보내기("실내로 바꾸기"). 없으면(공유 보기 등) 버튼 없이 안내만
 */
export function PlanResult({
  plan,
  changed = [],
  view,
  header,
  onEdit,
  detail,
}: {
  plan: TripPlan;
  changed?: number[];
  view: TripView;
  header?: ReactNode;
  /** 고른 장소 카드 안에서 펼칠 상세(모바일만 보임, 데스크톱은 지도 위 사이드 패널) */
  detail?: ReactNode;
  onEdit?: (message: string) => void;
}) {
  const day = plan.days.find((d) => d.day === view.day) ?? plan.days[0];
  const weatherOf = (date: string) => plan.weather?.[date] ?? null;
  const weather = weatherOf(day.date);
  const wet = weather && day.items.length && isWetDay(weather) ? weather : null;
  const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
  const dayIssues = (plan.checks?.issues ?? []).filter((i) => i.day === day.day && i.kind !== 'empty'); // 빈 날은 아래 문구로
  const budget = plan.budget;
  const root = useRef<HTMLDivElement>(null);
  // 고른 카드가 펼쳐지면(지도 핀으로 골라도) 펼친 내용까지 보이게. 모바일은 아래 수정 바 자리를 비워 둠
  const selected = view.selected;
  const hasDetail = Boolean(detail);
  useEffect(() => {
    if (!selected || !hasDetail) return;
    // 목록 칸만 세로로 움직임(scrollIntoView는 바깥 틀까지 밀 수 있음). 모바일은 아래 수정 바 자리(128px)를 비워 둠
    const gap = isDesktop() ? 16 : 128;
    const id = requestAnimationFrame(() => {
      const card = document.getElementById(placeCardId(selected));
      const box = scrollParent(card);
      if (!card || !box) return;
      const top = card.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      const bottom = top + card.offsetHeight;
      // 붙어 있는 탭(sticky) 아래로 가린 카드도 끌어내림
      const head = box.querySelector<HTMLElement>('[data-sticky-head]')?.offsetHeight ?? 0;
      if (top - head < box.scrollTop) box.scrollTo({ top: top - head - 8, behavior: 'smooth' });
      else if (bottom > box.scrollTop + box.clientHeight - gap) box.scrollTo({ top: Math.min(top - head - 8, bottom - box.clientHeight + gap), behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [selected, hasDetail]);
  // 날짜를 바꾸면 스크롤을 맨 위로(앞 날짜를 내려 둔 자리에서 새 날짜 중간부터 보이지 않게)
  const pickDay = (id: string) => {
    view.setDay(Number(id));
    const box = scrollParent(root.current);
    if (box && box.scrollTop > 0) box.scrollTo({ top: 0 });
  };

  return (
    <div ref={root} className="flex flex-col gap-4">
      <StickyHead>
        {header}
        <DayTabs
          days={plan.days.map((d) => {
            const w = weatherOf(d.date);
            return {
              id: String(d.day),
              label: `${d.day}일차`,
              date: `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))}(${d.weekday})${changed.includes(d.day) ? ' · 바뀜' : ''}`,
              icon: w ? <WeatherIcon condition={w.condition} label={w.label} /> : undefined,
            };
          })}
          value={String(day.day)}
          onChange={pickDay}
          // 화면 끝까지 밀려 나가게(가장자리 흐림이 목록 칸 끝에 걸리도록) 바깥 여백만큼 넓힘
          className="-mx-5 [&>[role=tablist]]:px-5"
        />
      </StickyHead>
      <p className="text-secondary text-fg-secondary">
        {day.kind === 'travel' ? '이동하는 날이에요.' : [day.areas.join('·'), day.theme].filter(Boolean).join(' · ')}
        <span className="ml-2 text-caption text-fg-tertiary">{day.note}</span>
      </p>
      {day.point && day.kind !== 'travel' ? <p className="-mt-2 text-body text-fg">{day.point}</p> : null}
      {weather ? (
        <p className="-mt-2 flex items-center gap-1.5 text-caption text-fg-tertiary [&_svg]:size-4">
          <WeatherIcon condition={weather.condition} />
          {weatherText(weather)}
        </p>
      ) : null}
      {wet ? (
        <Notice
          kind="weather"
          title={`${day.day}일차에 ${wet.label} 소식이 있어요${wet.precipProb ? ` (강수 ${wet.precipProb}%)` : ''}`}
          action={
            onEdit ? (
              <Button size="sm" variant="outline" onClick={() => onEdit(indoorRequest(day.day, wet))}>
                실내로 바꾸기
              </Button>
            ) : undefined
          }
        >
          {onEdit ? '야외 장소를 실내로 바꿔 드릴 수 있어요. 바꾸면 그날만 다시 짜요.' : '야외 장소는 우산이나 실내 대안을 챙겨 주세요.'}
        </Notice>
      ) : null}
      {day.items.length ? (
        <div className="flex flex-col">
          {day.fromAnchor ? <AnchorRow anchor={day.fromAnchor} side="from" /> : null}
          {day.items.map((it, i) => (
            <div key={it.candidateId} id={placeCardId(it.candidateId)} className="scroll-mt-44 scroll-mb-32">
              <PlaceCard
                order={i + 1}
                name={it.place.name}
                time={`${it.start}–${it.end}`}
                // 카드에는 거기서 하는 것만(고른 이유·팁은 펼친 상세에). 예전 일정은 이유
                meta={[it.place.category, it.does || it.why].filter(Boolean).join(' · ')}
                // 확인 못 했거나 시간이 안 맞을 때만 원문을 보여 줌(시간표로 맞는 곳은 배지 없이 깔끔하게)
                hours={it.hours === 'open' ? null : hoursText(it.place.openingHours, weekday)}
                badges={<PlaceBadges item={it} />}
                moveToNext={it.legToNext ? <Leg leg={it.legToNext} /> : undefined}
                selected={view.selected === it.candidateId}
                // 고른 카드를 다시 누르면 접힘
                onClick={() => view.setSelected(view.selected === it.candidateId ? null : it.candidateId)}
                expanded={detail ? <div className="px-3 pb-3">{detail}</div> : undefined}
              />
            </div>
          ))}
          {day.toAnchor ? <AnchorRow anchor={day.toAnchor} side="to" /> : null}
        </div>
      ) : day.kind === 'evening' ? (
        <p className="text-secondary text-fg-tertiary">늦게 도착하는 날이라 숙소로 바로 가요.</p>
      ) : day.kind !== 'travel' ? (
        <p className="text-secondary text-fg-tertiary">이날은 넣을 만한 장소를 찾지 못했어요.</p>
      ) : null}
      {dayIssues.length ? (
        <Notice kind="warning" title="이날 확인할 점">
          {dayIssues.map((i) => i.message).join(' · ')}
        </Notice>
      ) : null}
      {plan.lodging ? (
        <p className="text-caption text-fg-tertiary">
          숙소 지역: {plan.lodging.area}
          {plan.lodging.reason ? ` · ${plan.lodging.reason}` : ''}
        </p>
      ) : null}
      {plan.missingMustVisit.length ? (
        <Notice kind="warning" title="찾지 못한 꼭 갈 곳">
          {plan.missingMustVisit.join(', ')}: 지도에서 확인된 장소를 찾지 못해 넣지 않았어요. 정확한 이름으로 말씀해 주시면 다시 찾아볼게요.
        </Notice>
      ) : null}
      {budget?.overKrw ? (
        <Notice kind="warning" title={`예산을 1인 약 ${formatWon(budget.overKrw)} 넘어요`}>
          1인 예상 {formatWon(budget.totalKrw)}(추정) / 예산 {formatWon(budget.limitKrw ?? 0)}. {budget.tips.join(' ')}
        </Notice>
      ) : budget?.totalKrw ? (
        <p className="text-caption text-fg-tertiary">
          1인 예상 {formatWon(budget.totalKrw)}(추정)
          {budget.limitKrw ? ` · 예산 ${formatWon(budget.limitKrw)} 안` : ''}
        </p>
      ) : null}
      {budget?.rate && !budget.rate.fallback ? (
        // 환율 API 약관: 환율을 쓰는 화면에 출처 링크
        <p className="text-caption text-fg-tertiary">
          환율 1 {budget.rate.currency} = {budget.rate.krw.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}원
          {budget.rate.date ? `(${budget.rate.date})` : ''} ·{' '}
          <a href={EXCHANGE_ATTRIBUTION.url} target="_blank" rel="noreferrer" className="underline">
            {EXCHANGE_ATTRIBUTION.label}
          </a>
        </p>
      ) : null}
    </div>
  );
}

/**
 * 결과 목록 맨 위에 붙는 머리(결과 탭·날짜 탭). TripLayout 결과 칸의 좌우 px-5·위 pt-4(lg:pt-5)만큼 넓혀
 * 바탕을 칠해서, 밑으로 지나가는 카드가 비치지 않게 합니다.
 */
export function StickyHead({ children }: { children: ReactNode }) {
  return <div data-sticky-head className="sticky top-0 z-10 -mx-5 -mt-4 flex flex-col gap-4 bg-(--pane-bg,var(--color-bg)) px-5 pt-4 pb-2 lg:-mt-5 lg:pt-5">{children}</div>;
}

/** 세로로 스크롤되는 가장 가까운 조상(결과 칸 목록·바텀시트) */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if ((y === 'auto' || y === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
