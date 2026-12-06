import { useState } from 'react';
import { ExternalLink, Footprints, Star, CirclePlay } from 'lucide-react';
import logo from '../assets/plavel-logo.png';
import {
  AiMessage, Badge, BottomSheet, Button, ChatInput, MapPin, PlaceCard, PlaceDetail, ResultTabs, SidePanel, UserMessage,
  type ResultTab,
} from '../components';
import { cn } from '../components/cn';

const PLACES = [
  { order: 1, name: '센소지', time: '09:30–10:30', meta: '사원 · 아사쿠사', x: 15, y: 64 },
  { order: 2, name: '텐동 마사루', time: '11:00–12:00', meta: '식당 · 1인 2,500엔', x: 35, y: 37 },
  { order: 3, name: '우에노 공원', time: '13:30–15:00', meta: '공원 · 무료', x: 57.5, y: 58 },
  { order: 4, name: '아메요코 시장', time: '15:30–17:00', meta: '시장 · 우에노', x: 82.5, y: 32 },
];

function Chat() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
        <UserMessage>12월 20일부터 3박 4일 도쿄, 둘이서 맛집 위주로!</UserMessage>
        <AiMessage>
          <p>좋아요. 첫날은 아사쿠사에서 시작해 우에노로 넘어가는 동선을 짰어요. 이동은 모두 도보와 지하철 20분 안쪽이에요.</p>
          <p className="text-secondary text-fg-secondary">오른쪽 결과에서 일정·지도·예산·예약을 볼 수 있어요.</p>
        </AiMessage>
      </div>
      <div className="p-4"><ChatInput /></div>
    </div>
  );
}

function FakeMap({ selected, onSelect }: { selected: number | null; onSelect: (n: number) => void }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-surface-sunken">
      <svg viewBox="0 0 400 188" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
        <path d="M-10 140 C 80 120, 160 160, 410 90" className="fill-none stroke-line-subtle" strokeWidth={8} />
        <path d="M120 -10 L 150 200" className="fill-none stroke-line-subtle" strokeWidth={8} />
        <path d="M260 -10 C 250 60, 300 120, 290 200" className="fill-none stroke-line-subtle" strokeWidth={8} />
        <path d="M60 120 L 140 70 L 230 110 L 330 60" className="fill-none stroke-map-route" strokeWidth={3} strokeLinejoin="round" />
      </svg>
      {PLACES.map((p) => (
        <div key={p.order} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
          <MapPin order={p.order} selected={selected === p.order} onClick={() => onSelect(p.order)} />
        </div>
      ))}
      <span className="absolute bottom-2 left-3 text-caption text-fg-tertiary">예시 지도 (실제로는 카카오·구글 지도)</span>
    </div>
  );
}

function Results({ desktop }: { desktop: boolean }) {
  const [tab, setTab] = useState<ResultTab>('map');
  const [sel, setSel] = useState<number | null>(3);
  const place = PLACES.find((p) => p.order === sel);
  return (
    <div className="flex h-full flex-col">
      <div className="p-4"><ResultTabs value={tab} onChange={setTab} className="mx-auto max-w-md" /></div>
      <div className="relative flex-1 overflow-y-auto">
        {tab === 'map' && (
          <>
            <FakeMap selected={sel} onSelect={setSel} />
            {place && desktop && (
              <SidePanel onClose={() => setSel(null)} className="absolute top-3 right-3 bottom-auto">
                <PlaceDetail order={place.order} name={place.name} meta={`${place.meta} · ${place.time}`} />
              </SidePanel>
            )}
            {place && !desktop && (
              <BottomSheet className="absolute inset-x-0 bottom-0">
                <PlaceDetail order={place.order} name={place.name} meta={`${place.meta} · ${place.time}`} />
              </BottomSheet>
            )}
          </>
        )}
        {tab === 'schedule' && (
          <div className="mx-auto max-w-content px-5 pb-8">
            <h2 className="mb-4 text-title text-fg">1일차 · 12월 20일 (토)</h2>
            {PLACES.map((p, i) => (
              <PlaceCard key={p.order} order={p.order} name={p.name} time={p.time} meta={p.meta} selected={sel === p.order} onClick={() => setSel(p.order)}
                badges={i === 0 ? <><Badge tone="success">영업 중</Badge><Badge tone="accent" icon={<Star fill="currentColor" />}>추천</Badge><Badge tone="primary" icon={<CirclePlay />}>영상 3개</Badge></> : undefined}
                moveToNext={i < PLACES.length - 1 ? <><Footprints />도보 {8 + i * 4}분</> : undefined} />
            ))}
          </div>
        )}
        {tab === 'budget' && (
          <div className="mx-auto max-w-content px-5 pb-8">
            <h2 className="mb-4 text-title text-fg">예산 (2인)</h2>
            <div className="divide-y divide-line-subtle rounded-xl bg-surface-raised px-4 shadow-sm dark:border dark:border-line-subtle">
              {[['항공', '₩ 640,000'], ['숙소 3박', '₩ 420,000'], ['식비', '₩ 120,000'], ['교통·입장료', '₩ 60,000']].map(([k, v]) => (
                <div key={k} className="flex justify-between py-3"><span className="text-secondary text-fg-secondary">{k}</span><span className="text-numeric text-fg">{v}</span></div>
              ))}
              <div className="flex justify-between py-3"><span className="text-body-strong text-fg">합계</span><span className="text-numeric text-primary">₩ 1,240,000</span></div>
            </div>
          </div>
        )}
        {tab === 'booking' && (
          <div className="mx-auto flex max-w-content flex-col gap-3 px-5 pb-8">
            <h2 className="mb-1 text-title text-fg">예약</h2>
            {[['인천 → 하네다 항공권', '12/20 09:10 · 2인'], ['우에노 호텔 3박', '12/20–12/23 · 2인']].map(([t, m]) => (
              <div key={t} className="flex items-center justify-between gap-3 rounded-xl bg-surface-raised p-4 shadow-sm dark:border dark:border-line-subtle">
                <div className="flex flex-col"><span className="text-body-strong text-fg">{t}</span><span className="text-secondary text-fg-tertiary">{m}</span></div>
                <Button size="sm" icon={<ExternalLink />}>예약하러 가기</Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** 여행 결과 화면. 1024px 이상은 데스크톱 2단, 미만은 모바일 웹 1단. */
export function TripScreen() {
  const [mobileView, setMobileView] = useState<'chat' | 'result'>('result');
  return (
    <div className="flex h-screen flex-col bg-bg text-fg">
      <header className="flex h-header shrink-0 items-center gap-2 border-b border-line-subtle bg-surface px-5">
        <img src={logo} alt="" className="h-7 w-auto" />
        <span className="text-subtitle">Plavel</span>
        <span className="ml-2 truncate text-secondary text-fg-tertiary">도쿄 3박 4일</span>
        <div className="ml-auto flex gap-1 rounded-full bg-surface-sunken p-1 lg:hidden">
          {(['chat', 'result'] as const).map((v) => (
            <button key={v} type="button" onClick={() => setMobileView(v)}
              className={cn('h-8 cursor-pointer rounded-full px-3 text-label', mobileView === v ? 'bg-surface-raised font-semibold shadow-sm' : 'text-fg-secondary')}>
              {v === 'chat' ? '대화' : '결과'}
            </button>
          ))}
        </div>
      </header>
      {/* 데스크톱 */}
      <div className="hidden min-h-0 flex-1 lg:flex">
        <div className="w-chat-panel shrink-0 border-r border-line-subtle bg-surface"><Chat /></div>
        <div className="min-w-0 flex-1"><Results desktop /></div>
      </div>
      {/* 모바일 웹 */}
      <div className="min-h-0 flex-1 lg:hidden">
        {mobileView === 'chat' ? <div className="mx-auto h-full max-w-content"><Chat /></div> : <Results desktop={false} />}
      </div>
    </div>
  );
}
