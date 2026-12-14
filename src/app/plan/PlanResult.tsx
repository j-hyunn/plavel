'use client';

import { useState } from 'react';
import { Bus, Car, CirclePlay, Footprints, Star } from 'lucide-react';
import { Badge, DayTabs, Notice, PlaceCard } from '@/components';
import { hoursText, legLabel, type PlanLeg, type TripPlan } from '@/lib/agent/plan';

/**
 * 대화 안에 보이는 일정(WBS 3.4). 날짜 탭 + 시간순 장소 카드 + 이동 구간.
 * 결과 화면(4.3 일정 탭, 지도·예산·예약)이 생기면 그쪽으로 옮깁니다. 카드를 누르면 지도 앱에서 장소를 엽니다(장소 상세는 4.8).
 */
const LEG_ICON = { walk: Footprints, transit: Bus, drive: Car } as const;

function Leg({ leg }: { leg: PlanLeg }) {
  const Icon = LEG_ICON[leg.mode];
  return (
    <>
      <Icon />
      {legLabel(leg)}
      {leg.durationMin > 60 ? <span className="ml-1 rounded-full bg-warning-soft px-2 py-0.5 font-semibold text-warning-fg">이동이 길어요</span> : null}
    </>
  );
}

/** changed: 수정으로 바뀐 날. 있으면 그 첫날을 먼저 펼치고 날짜 탭에 "바뀜"을 붙임 */
export function PlanResult({ plan, changed = [] }: { plan: TripPlan; changed?: number[] }) {
  const first = plan.days.find((d) => changed.includes(d.day)) ?? plan.days.find((d) => d.items.length) ?? plan.days[0];
  const [dayId, setDayId] = useState(String(first.day));
  const day = plan.days.find((d) => String(d.day) === dayId) ?? first;
  const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();

  return (
    <div className="flex flex-col gap-4">
      <DayTabs
        days={plan.days.map((d) => ({ id: String(d.day), label: `${d.day}일차`, date: `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))}(${d.weekday})${changed.includes(d.day) ? ' · 바뀜' : ''}` }))}
        value={String(day.day)}
        onChange={setDayId}
      />
      <p className="text-secondary text-fg-secondary">
        {day.kind === 'travel' ? '이동하는 날이에요.' : [day.areas.join('·'), day.theme].filter(Boolean).join(' · ')}
        <span className="ml-2 text-caption text-fg-tertiary">{day.note}</span>
      </p>
      {day.items.length ? (
        <div className="flex flex-col">
          {day.items.map((it, i) => (
            <PlaceCard
              key={it.candidateId}
              order={i + 1}
              name={it.place.name}
              time={`${it.start}–${it.end}`}
              meta={[it.place.category, it.why].filter(Boolean).join(' · ')}
              // 확인 못 했거나 시간이 안 맞을 때만 원문을 보여 줌(시간표로 맞는 곳은 배지 없이 깔끔하게)
              hours={it.hours === 'open' ? null : hoursText(it.place.openingHours, weekday)}
              badges={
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
              }
              moveToNext={it.legToNext ? <Leg leg={it.legToNext} /> : undefined}
              onClick={() => it.place.url && window.open(it.place.url, '_blank', 'noopener')}
            />
          ))}
        </div>
      ) : day.kind !== 'travel' ? (
        <p className="text-secondary text-fg-tertiary">이날은 넣을 만한 장소를 찾지 못했어요.</p>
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
    </div>
  );
}
