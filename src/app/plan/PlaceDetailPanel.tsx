'use client';

import { useState, type ReactNode } from 'react';
import { CirclePlay, Clock, MapPinned, Shuffle, Star, Wallet } from 'lucide-react';
import { Button, PlaceChoice, PlaceDetail, Skeleton, toast } from '@/components';
import { hoursText, youtubeUrl, type PlanItem, type TripPlan } from '@/lib/agent/plan';
import { displayAddress } from '@/lib/places/address';
import { swapBlocked, swapItem, type SwapOption } from '@/lib/agent/swap';
import type { SwapRequest, SwapResponse, TripConditions } from '@/lib/types';
import { PlaceBadges } from './PlanResult';
import type { TripView } from './TripResult';

/** 고른 장소(날짜 탭의 날에서). 없으면 null */
export function selectedPlace(plan: TripPlan, view: TripView): { item: PlanItem; order: number; day: number; date: string } | null {
  const day = plan.days.find((d) => d.day === view.day);
  const at = day?.items.findIndex((i) => i.candidateId === view.selected) ?? -1;
  return day && at >= 0 ? { item: day.items[at], order: at + 1, day: day.day, date: day.date } : null;
}

const ERRORS: Record<string, string> = {
  login_required: '로그인이 풀렸어요. 다시 로그인해 주세요.',
  not_found: '일정이 바뀌어서 이 장소를 찾지 못했어요. 다시 눌러 주세요.',
};

type Swap = { status: 'idle' } | { status: 'loading' } | { status: 'done'; options: SwapOption[] };

/**
 * 장소 상세(WBS 4.8). 모바일은 그 일정 카드 안에서 펼침(inline, PlanResult의 detail), 데스크톱은 지도 위 사이드 패널(TripLayout의 detail).
 * 영업시간·평점·가격·주소·영상, 길찾기, "다른 곳으로 바꾸기": POST /api/agent/plan/swap이 근처 같은 종류 중
 * 바꾼 뒤 검증을 통과한 곳을 최대 3곳 주고, 고르면 onSwap(그날·예산을 일정에 넣는 건 위에서 applySwap). 수정 게이지는 쓰지 않음.
 * 고른 장소가 바뀌면 처음 상태로 돌아가도록 부르는 쪽이 key를 장소 번호로 줌.
 */
export function PlaceDetailPanel({
  plan,
  conditions,
  view,
  disabled,
  onSwap,
  inline,
}: {
  /** 일정 카드 안에서 펼침(모바일): 카드가 이미 보여 주는 이름·설명·배지는 뺌 */
  inline?: boolean;
  plan: TripPlan;
  conditions: TripConditions;
  view: TripView;
  /** 대화가 답을 기다리는 중(그 사이 일정이 바뀔 수 있어 바꾸기를 막음) */
  disabled?: boolean;
  onSwap?: (option: SwapOption, from: PlanItem) => void;
}) {
  const [swap, setSwap] = useState<Swap>({ status: 'idle' });
  const sel = selectedPlace(plan, view);
  if (!sel) return null;
  const { item: it, order, date } = sel;
  const p = it.place;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const blocked = swapBlocked(it);

  async function findSwaps() {
    setSwap({ status: 'loading' });
    const body: SwapRequest = { conditions, plan, day: sel!.day, candidateId: it.candidateId };
    try {
      const res = await fetch('/api/agent/plan/swap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : '');
      setSwap({ status: 'done', options: (data as SwapResponse).options });
    } catch (e) {
      setSwap({ status: 'idle' });
      toast(ERRORS[e instanceof Error ? e.message : ''] ?? '바꿀 곳을 찾지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    }
  }

  const facts: Array<{ icon: ReactNode; text: ReactNode } | null> = [
    { icon: <Clock />, text: hoursText(p.openingHours, weekday, 200) ?? '영업시간 정보가 없어요' },
    p.rating != null ? { icon: <Star />, text: `평점 ${p.rating}${p.ratingCount ? ` (리뷰 ${p.ratingCount.toLocaleString('ko-KR')})` : ''}` } : null,
    priceText(it) ? { icon: <Wallet />, text: priceText(it) } : null,
    p.address ? { icon: <MapPinned />, text: displayAddress(p.address) } : null,
    it.youtube
      ? {
          icon: <CirclePlay />,
          text: (
            <>
              {/* 이 장소가 나온 영상마다 그 장면으로 가는 링크(예전 일정은 첫 영상 하나만 있음) */}
              <span className="flex flex-col gap-1">
                {(it.youtube.videos?.length ? it.youtube.videos : [{ videoId: it.youtube.videoId, timestampSeconds: it.youtube.timestampSeconds }]).map((v, n, all) => (
                  <span key={v.videoId}>
                    <a href={youtubeUrl(v)} target="_blank" rel="noopener noreferrer" className="text-link underline">
                      {it.youtube!.userVideo && n === 0 ? '넣어 주신 영상 YouTube에서 보기' : all.length > 1 ? `YouTube 영상 ${n + 1} 보기` : 'YouTube에서 영상 보기'}
                    </a>
                    {v.timestampSeconds ? <span className="text-fg-tertiary"> · {clock(v.timestampSeconds)}부터</span> : null}
                  </span>
                ))}
              </span>
              {/* 출처 표시(유튜브 정책 F.2): 이 장소가 나온 영상 수. 링크는 그중 최대 5개 */}
              {!it.youtube.userVideo ? (
                <span className="block text-fg-tertiary">
                  출처: YouTube 여행 영상 {it.youtube.mentions}개{it.youtube.mentions > (it.youtube.videos?.length ?? 1) ? ` 중 ${it.youtube.videos?.length ?? 1}개 링크` : ''}
                </span>
              ) : null}
              {it.youtube.note ? <span className="block text-fg-tertiary">{it.youtube.note}</span> : null}
            </>
          ),
        }
      : null,
  ];

  return (
    <PlaceDetail
      order={order}
      name={p.name}
      meta={[p.category, `${it.start}–${it.end}`].join(' · ')}
      // 하는 것(does)이 있으면 그 아래에 고른 이유. 예전 일정은 이유만
      description={it.does || it.why || undefined}
      reason={it.does ? it.why || undefined : undefined}
      tip={it.tip || undefined}
      badges={<PlaceBadges item={it} />}
      facts={facts.filter((f) => f != null)}
      mapUrl={p.url}
      hideHeader={inline}
    >
      {onSwap ? (
        <div className="flex flex-col gap-2 border-t border-line-subtle pt-3">
          {blocked ? (
            <span className="text-caption text-fg-tertiary">{blocked}</span>
          ) : swap.status === 'idle' ? (
            <>
              <Button size="sm" variant="outline" className="self-start" disabled={disabled} onClick={() => void findSwaps()}>
                <Shuffle />
                다른 곳으로 바꾸기
              </Button>
              <span className="text-caption text-fg-tertiary">근처의 비슷한 곳으로 바꿔요. 수정 게이지는 쓰지 않아요.</span>
            </>
          ) : swap.status === 'loading' ? (
            <>
              <span className="text-secondary text-fg-secondary">근처에서 바꿀 곳을 찾고 있어요</span>
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </>
          ) : swap.options.length ? (
            <>
              <span className="text-body-strong text-fg">이곳 대신</span>
              {swap.options.map((o) => {
                const next = swapItem(o);
                if (!next) return null;
                return (
                  <PlaceChoice
                    key={o.candidateId}
                    name={next.place.name}
                    time={`${next.start}–${next.end}`}
                    meta={next.why}
                    badges={next.youtube || next.hours === 'unknown' ? <PlaceBadges item={next} /> : undefined}
                    disabled={disabled}
                    onClick={() => onSwap(o, it)}
                  />
                );
              })}
              <Button size="sm" variant="ghost" className="self-start" onClick={() => setSwap({ status: 'idle' })}>
                그대로 두기
              </Button>
            </>
          ) : (
            <span className="text-secondary text-fg-secondary">
              근처에 영업시간·이동이 맞는 곳을 찾지 못했어요. 대화로 말씀해 주시면 그날을 다시 짜 드릴게요.
            </span>
          )}
        </div>
      ) : null}
    </PlaceDetail>
  );
}

/** 1인 가격(구글 가격대) 또는 입장료(TourAPI). 모르면 null */
function priceText(it: PlanItem): string | null {
  const r = it.place.priceRange;
  if (r) return `1인 ${r.min.toLocaleString('ko-KR')}${r.max != null ? `~${r.max.toLocaleString('ko-KR')}` : ' 이상'} ${r.currency}`;
  const f = it.place.entranceFee;
  if (f) return f.amount === 0 ? '입장료 무료' : `입장료 ${f.amount.toLocaleString('ko-KR')}${f.currency === 'KRW' ? '원' : ` ${f.currency}`}`;
  return null;
}

/** 영상 속 시각 125 → 2:05, 3725 → 1:02:05 */
export function clock(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
