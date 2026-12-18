import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Sparkles } from 'lucide-react';
import { Button } from './ui/button';
import { AiMessage, UserMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { EditRequestBar } from './EditRequestBar';
import { MapPin } from './MapPin';
import { PlaceCard } from './PlaceCard';
import { PlaceDetail } from './PlaceDetail';
import { ResultTabs, type ResultTab } from './ResultTabs';
import { PlanCard } from './PlanCard';
import { SharedTripLayout, TripLayout } from './TripLayout';

const PLACES = [
  { order: 1, name: '센소지', time: '09:30–10:30', meta: '사원 · 아사쿠사' },
  { order: 2, name: '텐동 마사루', time: '11:00–12:00', meta: '식당 · 1인 2,500엔' },
  { order: 3, name: '우에노 공원', time: '13:30–15:00', meta: '공원 · 무료' },
];

/** 공유받은 여행 보기(5.2): 대화 없이 결과 칸만, 로그인 없이 */
function SharedDemo({ initialDetail = null }: { initialDetail?: number | null }) {
  const [tab, setTab] = useState<ResultTab>('schedule');
  const [sel, setSel] = useState<number | null>(initialDetail);
  const place = PLACES.find((p) => p.order === sel);
  return (
    <SharedTripLayout
      header={
        <>
          <img src="/plavel-logo.png" alt="Plavel" className="h-6 w-auto" />
          <div className="min-w-0">
            <h1 className="truncate text-subtitle">도쿄 3박 4일 여행</h1>
            <p className="truncate text-caption text-fg-secondary">12월 20일–23일 · 3박 4일 · 2명 · 장소 3곳</p>
          </div>
        </>
      }
      actions={<Button size="sm" className="max-lg:hidden"><Sparkles />나도 여행 짜기</Button>}
      result={
        <div className="flex flex-col gap-4">
          <ResultTabs value={tab} onChange={setTab} />
          <div>
            {PLACES.map((p) => (
              <PlaceCard key={p.order} order={p.order} name={p.name} time={p.time} meta={p.meta} selected={sel === p.order} onClick={() => setSel(p.order)} />
            ))}
          </div>
        </div>
      }
      map={<div className="absolute inset-0 bg-surface-sunken" />}
      detail={place ? <PlaceDetail order={place.order} name={place.name} meta={`${place.meta} · ${place.time}`} /> : null}
      onCloseDetail={() => setSel(null)}
      editBar={<Button size="lg" className="w-full shadow-lg"><Sparkles />나도 대화로 여행 짜기</Button>}
    />
  );
}

function Demo({ withResult = true, initialOpen = true, initialDetail = null }: { withResult?: boolean; initialOpen?: boolean; initialDetail?: number | null }) {
  const [open, setOpen] = useState(initialOpen);
  const [tab, setTab] = useState<ResultTab>('schedule');
  const [sel, setSel] = useState<number | null>(initialDetail);
  const place = PLACES.find((p) => p.order === sel);
  return (
    <TripLayout
      open={open}
      onOpenChange={setOpen}
      resultTitle="도쿄 여행 일정"
      header={
        <>
          <Button variant="ghost" size="icon" aria-label="홈으로"><ArrowLeft /></Button>
          <h1 className="truncate text-title">도쿄 여행</h1>
        </>
      }
      chat={
        <div className="flex h-full flex-col">
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
            <UserMessage>12월 20일부터 3박 4일 도쿄, 둘이서 맛집 위주로</UserMessage>
            <AiMessage>
              <p>첫날은 아사쿠사에서 시작해 우에노로 넘어가는 동선을 짰어요.</p>
              {withResult ? <PlanCard title="도쿄 여행 일정" dates="12/20(토)–12/23(화) · 3박 4일" meta="장소 3곳 · 1인 약 82만 원(추정)" onClick={() => setOpen(true)} /> : null}
            </AiMessage>
          </div>
          <div className="p-4"><ChatInput /></div>
        </div>
      }
      result={
        withResult ? (
          <div className="flex flex-col gap-4">
            <ResultTabs value={tab} onChange={setTab} />
            <div>
              {PLACES.map((p) => (
                <PlaceCard key={p.order} order={p.order} name={p.name} time={p.time} meta={p.meta} selected={sel === p.order} onClick={() => setSel(p.order)} />
              ))}
            </div>
          </div>
        ) : undefined
      }
      map={
        <div className="absolute inset-0 bg-surface-sunken">
          {PLACES.map((p, i) => (
            <div key={p.order} className="absolute" style={{ left: `${20 + i * 25}%`, top: `${30 + (i % 2) * 25}%` }}>
              <MapPin order={p.order} selected={sel === p.order} onClick={() => setSel(p.order)} />
            </div>
          ))}
        </div>
      }
      detail={place ? <PlaceDetail order={place.order} name={place.name} meta={`${place.meta} · ${place.time}`} /> : null}
      onCloseDetail={() => setSel(null)}
      editBar={<EditRequestBar usage={{ remaining: 720, total: 1000 }} onSend={() => setOpen(false)} />}
    />
  );
}

const meta = {
  title: '컴포넌트/화면 배치 (TripLayout)',
  component: Demo,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 1024 이상: 일정 카드를 누르면 대화가 420으로 줄고 결과 목록 | 지도가 오른쪽에서 밀려 나옴. 장소를 누르면 지도 위 사이드 패널 */
export const 데스크톱: Story = { args: { initialDetail: 3 }, globals: { viewport: { value: 'desktop' } } };

/** 1024 미만 결과 화면: 화면 전체로 넘어감. 위 지도 + 아래 시트 + 수정 요청 바, 왼쪽 위 화살표로 대화로 돌아감 */
export const 모바일_결과: Story = { globals: { viewport: { value: 'mobile' } } };

/** 1024 미만에서 장소를 누르면 바텀시트 */
export const 모바일_장소_상세: Story = { args: { initialDetail: 2 }, globals: { viewport: { value: 'mobile' } } };

/** 1024 미만 대화: 일정 카드를 누르면 결과 화면으로 넘어감 */
export const 모바일_대화: Story = { args: { initialOpen: false }, globals: { viewport: { value: 'mobile' } } };

/** 1024 이상 결과를 닫은 상태: 대화만 가운데 */
export const 데스크톱_닫힘: Story = { args: { initialOpen: false }, globals: { viewport: { value: 'desktop' } } };

/** 일정이 나오기 전: 대화만 가운데 1단 */
export const 일정_전: Story = { args: { withResult: false }, globals: { viewport: { value: 'desktop' } } };

/** 공유받은 여행(5.2) 데스크톱: 결과 목록 | 지도, 위 오른쪽에 "나도 여행 짜기" */
export const 공유_보기_데스크톱: Story = { render: () => <SharedDemo initialDetail={2} />, globals: { viewport: { value: 'desktop' } } };

/** 공유받은 여행(5.2) 모바일: 위 지도 + 아래 시트, 맨 아래 "나도 대화로 여행 짜기" */
export const 공유_보기_모바일: Story = { render: () => <SharedDemo />, globals: { viewport: { value: 'mobile' } } };
