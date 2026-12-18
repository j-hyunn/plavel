import type { Meta, StoryObj } from '@storybook/react-vite';
import { BedDouble, Plane, TramFront, Ticket, Utensils } from 'lucide-react';
import { BookingOption } from './BookingOption';
import { BookingSearch } from './BookingSearch';
import { BudgetTable, PriceInput } from './BudgetTable';
import { Button } from './ui/button';

const meta = { title: '컴포넌트/예산·예약', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const ITEMS = [
  { label: '항공', icon: <Plane />, amount: 320000, estimated: true },
  { label: '숙소 3박', icon: <BedDouble />, amount: 210000, foreign: '¥ 23,000', estimated: true },
  { label: '식비', icon: <Utensils />, amount: 120000, foreign: '¥ 13,200' },
  { label: '교통', icon: <TramFront />, amount: 45000, foreign: '¥ 4,900' },
  { label: '입장료', icon: <Ticket />, amount: 30000, foreign: '¥ 3,300' },
];

/** 항목별 1인 금액, 합계, 입력 예산 대비 남은 금액. 외화는 원화 아래에. */
export const 예산표: Story = {
  render: () => <BudgetTable className="max-w-xl" items={ITEMS} budget={800000} asOf="12/6 10:00 환율 · 1엔 = 9.1원" />,
};

/** 예산을 넘으면 위에 경고와 대안 행동. */
export const 예산_초과: Story = {
  render: () => (
    <BudgetTable className="max-w-xl" items={ITEMS} budget={700000} asOf="12/6 10:00 환율" overAction={<Button size="sm" variant="outline">줄이는 안 보기</Button>} />
  ),
};

/** 일정에서 나온 예산 탭 모양: 대략값은 "약", 근거 한 줄, 빠진 항목, 예산 밖 항목, 실제 가격 입력. */
export const 추정과_실제_가격: Story = {
  render: () => (
    <BudgetTable
      className="max-w-xl"
      budget={600000}
      asOf="1 JPY = 9.12원 (2026-12-16)"
      items={[
        { label: '항공', icon: <Plane />, amount: 0, excluded: '항공권 있음' },
        {
          label: '숙소', icon: <BedDouble />, amount: 240000, estimated: false,
          action: <PriceInput label="숙소" value={480000} people={2} onSubmit={() => new Promise((r) => setTimeout(r, 600))} />,
        },
        { label: '현지 교통', icon: <TramFront />, amount: 45000, foreign: '4,900 JPY', estimated: true, note: '일정 속 대중교통 요금 · 공항 ↔ 숙소 왕복' },
        { label: '식비', icon: <Utensils />, amount: 120000, foreign: '13,200 JPY', estimated: true, note: '일정 속 식당 6번·카페 2번 + 아침 3번' },
        { label: '입장료', icon: <Ticket />, amount: 30000, foreign: '3,300 JPY', estimated: true, counted: false },
      ]}
    />
  ),
};

/** 실제 가격 입력칸. 닫혀 있으면 링크 버튼, 누르면 금액(일행 합계)을 넣는 칸. */
export const 실제_가격_입력: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-4">
      <PriceInput label="항공" people={2} onSubmit={() => new Promise((r) => setTimeout(r, 600))} />
      <PriceInput label="숙소" people={1} value={210000} onSubmit={() => new Promise((r) => setTimeout(r, 600))} />
    </div>
  ),
};

/** 항공·숙소 후보 2~3개. 추천 후보는 코랄 테두리. "예약하기"는 예약 사이트 검색 결과로 나갑니다. */
export const 예약_후보: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-3">
      <BookingOption kind="flight" recommended title="대한항공 KE703" meta="12/20 09:10 인천 → 11:30 나리타 · 직항" price="₩ 310,000–360,000" reason="퇴근 다음 날 아침 출발이라 첫날 오후를 다 쓸 수 있어요." site="스카이스캐너" href="https://www.skyscanner.co.kr" checkedAt="10:00 기준" />
      <BookingOption kind="flight" title="제주항공 7C1102" meta="12/20 07:30 인천 → 09:50 나리타 · 직항" price="₩ 210,000–260,000" reason="가장 싸지만 새벽 5시에 공항에 가야 해요." site="스카이스캐너" href="https://www.skyscanner.co.kr" checkedAt="10:00 기준" />
      <BookingOption kind="hotel" title="우에노 지역 비즈니스호텔" meta="12/20–12/23 · 3박 · 트윈" price="₩ 65,000–80,000 / 박" reason="1·2일차 동선 한가운데라 이동이 가장 짧아요." site="아고다" href="https://www.agoda.com/ko-kr" />
    </div>
  ),
};

/** 예약 탭(4.5): 항목마다 날짜·도시·인원이 채워진 예약 사이트 검색 링크. 날짜를 못 채우는 사이트는 "첫 화면". */
export const 예약_검색_링크: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-3">
      <BookingSearch
        kind="flight" title="항공권" meta="인천 ↔ 도쿄 · 1/15(금)–1/17(일) · 어른 2·아이 1" price="1인 약 32만 원"
        links={[{ name: '네이버 항공권', href: 'https://flight.naver.com/flights/international/ICN-TYO:city-20270115/TYO:city-ICN-20270117?adult=2&child=1&infant=0&fareType=Y' }, { name: '스카이스캐너', href: 'https://www.skyscanner.co.kr/transport/flights/icn/tyoa/270115/270117/?adultsv2=2&childrenv2=5' }]}
      />
      <BookingSearch
        kind="lodging" title="숙소 2박" meta="도쿄 신주쿠 · 1/15(금)–1/17(일) · 2박 · 어른 2·아이 1" price="1인 약 18만 원" note="아고다는 도시 전체로 열려요. 지역은 사이트에서 골라 주세요."
        links={[{ name: '아고다', href: 'https://www.agoda.com/ko-kr/search?city=5085' }, { name: '부킹닷컴', href: 'https://www.booking.com/searchresults.ko.html?ss=도쿄 신주쿠' }]}
      />
      <BookingSearch
        kind="train" title="KTX" meta="서울 ↔ 부산 · 1/15(금)–1/17(일) · 2명" price="1인 약 12만 원" note="예매 사이트는 날짜·역을 미리 채울 수 없어요. 첫 화면에서 골라 주세요."
        links={[{ name: '코레일', href: 'https://www.korail.com/', prefilled: false }, { name: 'SRT', href: 'https://etk.srail.kr/', prefilled: false }]}
      />
      <BookingSearch kind="tour" title="투어·입장권" meta="도쿄 투어·체험·입장권 검색" links={[{ name: '마이리얼트립', href: 'https://www.myrealtrip.com/search?q=도쿄' }, { name: '클룩', href: 'https://www.klook.com/ko/search/result/?query=도쿄' }]} />
    </div>
  ),
};
