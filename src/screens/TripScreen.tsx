'use client';

import { useState } from 'react';
import { BedDouble, CirclePlay, Plane, Share2, Star, TramFront, Utensils } from 'lucide-react';
import logo from '../assets/plavel-logo.png';
import {
  AiMessage, Badge, BookingOption, BottomSheet, BudgetTable, Button, ChatInput, ConditionBar, DayTabs, Dialog, DialogContent,
  DialogDescription, DialogHeader, DialogTitle, EditRequestBar, MapPin, Notice, PlaceCard, PlaceDetail, ProfileMenu, ReportForm,
  ResultTabs, ShareForm, SidePanel, Toaster, TransitLeg, UserMessage, toast,
  type ResultTab,
} from '../components';
import { cn } from '@/lib/utils';

const PLACES = [
  { order: 1, name: '센소지', time: '09:30–10:30', meta: '사원 · 아사쿠사', x: 15, y: 64 },
  { order: 2, name: '텐동 마사루', time: '11:00–12:00', meta: '식당 · 1인 2,500엔', x: 35, y: 37 },
  { order: 3, name: '우에노 공원', time: '13:30–15:00', meta: '공원 · 무료', x: 57.5, y: 58 },
  { order: 4, name: '아메요코 시장', time: '15:30–17:00', meta: '시장 · 우에노', x: 82.5, y: 32 },
];

function Chat() {
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4"><ConditionBar dates="12/20–12/23 (3박 4일)" people="2명" budget="1인 80만 원" flight="항공권 아직" /></div>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
        <UserMessage>12월 20일부터 3박 4일 도쿄, 둘이서 맛집 위주로!</UserMessage>
        <AiMessage>
          <p>좋아요. 첫날은 아사쿠사에서 시작해 우에노로 넘어가는 동선을 짰어요. 이동은 모두 도보와 지하철 20분 안쪽이에요.</p>
          <p className="text-secondary text-fg-secondary">결과에서 일정·예산·예약을 보고, 지도에서 동선을 확인하세요.</p>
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

const DAYS = [
  { id: 'd1', label: '1일차', date: '12/20 (토)' },
  { id: 'd2', label: '2일차', date: '12/21 (일)' },
  { id: 'd3', label: '3일차', date: '12/22 (월)' },
  { id: 'd4', label: '4일차', date: '12/23 (화)' },
];

const BUDGET = [
  { label: '항공', icon: <Plane />, amount: 320000 },
  { label: '숙소 3박', icon: <BedDouble />, amount: 210000, foreign: '¥ 23,000' },
  { label: '식비', icon: <Utensils />, amount: 120000, foreign: '¥ 13,200' },
  { label: '교통·입장료', icon: <TramFront />, amount: 75000, foreign: '¥ 8,200' },
];

/** 일정·예산·예약 탭 내용. 지도는 탭이 아니라 늘 옆(데스크톱)이나 위(모바일)에 있습니다. */
function ResultList({ sel, onSelect }: { sel: number | null; onSelect: (n: number) => void }) {
  const [tab, setTab] = useState<ResultTab>('schedule');
  const [day, setDay] = useState('d1');
  return (
    <div className="flex flex-col gap-4 px-5 pt-4 pb-28">
      <ResultTabs value={tab} onChange={setTab} />
      {tab === 'schedule' && (
        <>
          <DayTabs days={DAYS} value={day} onChange={setDay} />
          <Notice kind="taste" title="취향 반영">맛집 위주로, 걷기는 보통으로 짰어요.</Notice>
          <div>
            {PLACES.map((p, i) => (
              <PlaceCard key={p.order} order={p.order} name={p.name} time={p.time} meta={p.meta} selected={sel === p.order} onClick={() => onSelect(p.order)}
                badges={i === 0 ? <><Badge tone="success">영업 중</Badge><Badge tone="accent"><Star fill="currentColor" />추천</Badge><Badge tone="primary"><CirclePlay />영상 3개</Badge></> : undefined}
                moveToNext={i < PLACES.length - 1 ? <TransitLeg mode={i === 1 ? 'subway' : 'walk'} label={i === 1 ? '긴자선 6분' : `도보 ${8 + i * 4}분`} className="py-0" /> : undefined} />
            ))}
          </div>
          <Notice kind="weather" title="2일차 오후에 비 소식이 있어요" action={<Button size="sm" variant="outline">실내로 바꾸기</Button>}>
            우에노 공원 대신 도쿄 국립박물관을 넣을 수 있어요.
          </Notice>
        </>
      )}
      {tab === 'budget' && <BudgetTable items={BUDGET} budget={800000} asOf="12/6 10:00 환율" />}
      {tab === 'booking' && (
        <>
          <BookingOption kind="flight" recommended title="대한항공 KE703" meta="12/20 09:10 인천 → 11:30 나리타 · 직항" price="₩ 310,000–360,000" reason="첫날 오후를 다 쓸 수 있어요." site="스카이스캐너" href="https://www.skyscanner.co.kr" checkedAt="10:00 기준" />
          <BookingOption kind="hotel" title="우에노 지역 비즈니스호텔" meta="12/20–12/23 · 3박 · 트윈" price="₩ 65,000–80,000 / 박" reason="1·2일차 동선 한가운데예요." site="아고다" href="https://www.agoda.com/ko-kr" />
        </>
      )}
    </div>
  );
}

function PlacePanel({ place, desktop, onClose, onReport }: { place: (typeof PLACES)[number]; desktop: boolean; onClose: () => void; onReport: () => void }) {
  const detail = <PlaceDetail order={place.order} name={place.name} meta={`${place.meta} · ${place.time}`} onReport={onReport} />;
  return desktop
    ? <SidePanel onClose={onClose} className="absolute top-3 right-3 bottom-auto">{detail}</SidePanel>
    : <BottomSheet className="absolute inset-x-0 bottom-0 z-10">{detail}</BottomSheet>;
}

/** 여행 결과 화면. 1024px 이상은 대화 | 결과 목록 | 넓은 지도, 미만은 위 지도 + 아래 시트. */
export function TripScreen() {
  const [mobileView, setMobileView] = useState<'chat' | 'result'>('result');
  const [sel, setSel] = useState<number | null>(() => (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches ? 3 : null));
  const [report, setReport] = useState(false);
  const [share, setShare] = useState(false);
  const place = PLACES.find((p) => p.order === sel);
  const editBar = <EditRequestBar remaining={3} total={5} onRequest={() => setMobileView('chat')} />;
  return (
    <div className="flex h-screen flex-col bg-bg text-fg">
      <header className="flex h-header shrink-0 items-center gap-2 border-b border-line-subtle bg-surface px-5">
        <img src={logo} alt="" className="h-7 w-auto" />
        <span className="text-subtitle">Plavel</span>
        <span className="ml-2 hidden truncate text-secondary text-fg-tertiary sm:inline">도쿄 3박 4일</span>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex gap-1 rounded-full bg-surface-sunken p-1 lg:hidden">
            {(['chat', 'result'] as const).map((v) => (
              <button key={v} type="button" onClick={() => setMobileView(v)}
                className={cn('h-8 cursor-pointer rounded-full px-3 text-label', mobileView === v ? 'bg-surface-raised font-semibold shadow-sm' : 'text-fg-secondary')}>
                {v === 'chat' ? '대화' : '결과'}
              </button>
            ))}
          </div>
          <Button size="sm" variant="outline" onClick={() => setShare(true)}><Share2 /><span className="max-sm:sr-only">공유</span></Button>
          <ProfileMenu nickname="제현" freeTripsLabel="이번 달 무료 여행 1개 남음" />
        </div>
      </header>
      {/* 데스크톱: 대화 | 결과 목록 | 지도 */}
      <div className="hidden min-h-0 flex-1 lg:flex">
        <div className="w-chat-panel shrink-0 border-r border-line-subtle bg-surface"><Chat /></div>
        <div className="relative w-side-panel shrink-0 overflow-y-auto border-r border-line-subtle bg-bg xl:w-[440px]">
          <ResultList sel={sel} onSelect={setSel} />
          <div className="sticky bottom-4 px-4">{editBar}</div>
        </div>
        <div className="relative min-w-0 flex-1">
          <FakeMap selected={sel} onSelect={setSel} />
          {place && <PlacePanel place={place} desktop onClose={() => setSel(null)} onReport={() => setReport(true)} />}
        </div>
      </div>
      {/* 모바일 웹: 위 지도 + 아래 시트 */}
      <div className="relative min-h-0 flex-1 lg:hidden">
        {mobileView === 'chat' ? (
          <div className="mx-auto h-full max-w-content"><Chat /></div>
        ) : (
          <div className="flex h-full flex-col">
            <div className="relative h-[34vh] shrink-0">
              <FakeMap selected={sel} onSelect={setSel} />
            </div>
            <div className="relative -mt-5 min-h-0 flex-1 overflow-y-auto rounded-t-xl bg-bg shadow-lg">
              <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-line" />
              <div className="mx-auto max-w-content"><ResultList sel={sel} onSelect={setSel} /></div>
            </div>
            {place && <PlacePanel place={place} desktop={false} onClose={() => setSel(null)} onReport={() => setReport(true)} />}
            {!place && <div className="absolute inset-x-4 bottom-4">{editBar}</div>}
          </div>
        )}
      </div>
      <Dialog open={report} onOpenChange={setReport}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>정보가 틀려요</DialogTitle>
            <DialogDescription>신고가 쌓이면 확인할 때까지 추천에서 빼요.</DialogDescription>
          </DialogHeader>
          <ReportForm place={place?.name ?? ''} onCancel={() => setReport(false)} onSubmit={() => { setReport(false); toast.success('신고를 받았어요. 고마워요!'); }} />
        </DialogContent>
      </Dialog>
      <Dialog open={share} onOpenChange={setShare}>
        <DialogContent>
          <DialogHeader><DialogTitle>친구에게 보내기</DialogTitle></DialogHeader>
          <ShareForm url="https://plavel.app/t/tokyo-3n4d-x8f2" />
        </DialogContent>
      </Dialog>
      <Toaster />
    </div>
  );
}
