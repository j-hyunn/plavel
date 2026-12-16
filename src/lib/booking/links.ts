/**
 * 예약 탭(WBS 4.5, 결정 12): 예약은 대행·제휴 없이 예약 사이트의 검색 결과 링크로만 보냅니다.
 * 조건(날짜·인원·출발지)과 일정(숙소 지역)으로 날짜·도시가 채워진 검색 주소를 코드가 만듭니다. AI·외부 호출 없음.
 * 사이트별 주소 형식과 확인한 날은 docs/booking.md. 주소가 바뀌면 여기와 그 문서를 함께 고칩니다.
 */
import { cityInfo } from '@/lib/places/cities';
import { daysBetween, addDays, needsFlight, type TripConditions } from '@/lib/agent/conditions';
import type { BudgetKey } from '@/lib/agent/budget';

export type BookingKind = 'flight' | 'lodging' | 'train' | 'bus' | 'tour';

export type BookingSite = {
  /** 예: naver_flight, skyscanner, agoda */
  id: string;
  /** 화면에 보이는 사이트 이름 */
  name: string;
  url: string;
  /** 날짜·도시가 채워진 검색 결과로 열리면 true. false면 사이트 첫 화면(날짜·역은 거기서 고름) */
  prefilled: boolean;
};

export type BookingItem = {
  kind: BookingKind;
  /** 예: 항공권, 숙소 3박 */
  title: string;
  /** 예: 인천 ↔ 도쿄 · 1/15(금)–1/17(일) · 어른 2·아이 1 */
  meta: string;
  /** 예산 탭의 같은 항목(1인 추정 금액을 함께 보여 줄 때) */
  budgetKey: BudgetKey | null;
  /** 사이트에서 직접 골라야 하는 것. 예: "인원은 사이트에서 다시 골라 주세요" */
  note: string | null;
  sites: BookingSite[];
};

export type TripBooking = { items: BookingItem[] };

// ── 코드표 ────────────────────────────────────────────────

/**
 * 도착 도시의 항공 코드. naver: 네이버 항공권(도시 코드는 `TYO:city`처럼 모든 공항), sky: 스카이스캐너(소문자, 도시 전체는 끝에 a·t 등).
 * 공항이 없는 도시(경주·전주 등)는 빼서 항공 링크를 만들지 않습니다.
 */
const FLIGHT_CODE: Record<string, { naver: string; sky: string }> = {
  제주: { naver: 'CJU', sky: 'cju' },
  부산: { naver: 'PUS', sky: 'pus' },
  여수: { naver: 'RSU', sky: 'rsu' },
  서울: { naver: 'SEL:city', sky: 'sela' },
  도쿄: { naver: 'TYO:city', sky: 'tyoa' },
  오사카: { naver: 'OSA:city', sky: 'osaa' },
  후쿠오카: { naver: 'FUK', sky: 'fuk' },
  삿포로: { naver: 'SPK:city', sky: 'cts' },
  오키나와: { naver: 'OKA', sky: 'oka' },
  타이베이: { naver: 'TPE:city', sky: 'tpet' },
  방콕: { naver: 'BKK:city', sky: 'bkkt' },
  다낭: { naver: 'DAD', sky: 'dad' },
  나트랑: { naver: 'CXR', sky: 'cxr' },
  세부: { naver: 'CEB', sky: 'ceb' },
  홍콩: { naver: 'HKG', sky: 'hkg' },
  싱가포르: { naver: 'SIN', sky: 'sin' },
  파리: { naver: 'PAR:city', sky: 'pari' },
  괌: { naver: 'GUM', sky: 'gum' },
};

/** 출발 공항(조건의 origin 글자). "서울"은 인천·김포 모두 */
const ORIGIN_CODE: Array<[RegExp, { naver: string; sky: string; name: string }]> = [
  [/인천/, { naver: 'ICN', sky: 'icn', name: '인천' }],
  [/김포/, { naver: 'GMP', sky: 'gmp', name: '김포' }],
  [/김해|부산/, { naver: 'PUS', sky: 'pus', name: '김해' }],
  [/청주/, { naver: 'CJJ', sky: 'cjj', name: '청주' }],
  [/대구/, { naver: 'TAE', sky: 'tae', name: '대구' }],
  [/광주/, { naver: 'KWJ', sky: 'kwj', name: '광주' }],
  [/무안/, { naver: 'MWX', sky: 'mwx', name: '무안' }],
  [/양양/, { naver: 'YNY', sky: 'yny', name: '양양' }],
  [/제주/, { naver: 'CJU', sky: 'cju', name: '제주' }],
  [/서울/, { naver: 'SEL:city', sky: 'sela', name: '서울' }],
];

/** 아고다 도시 ID(검색 주소에 도시 이름을 못 넣음). 2026-12-16 아고다 검색 제안 API로 확인. 오키나와는 본섬 */
const AGODA_CITY: Record<string, number> = {
  도쿄: 5085, 오사카: 9590, 후쿠오카: 16527, 삿포로: 3435, 오키나와: 717899, 타이베이: 4951, 방콕: 9395,
  다낭: 16440, 나트랑: 2679, 세부: 4001, 홍콩: 16808, 싱가포르: 4064, 파리: 15470, 괌: 6126,
};

// ── 사람 수 ──────────────────────────────────────────────

type Party = { adults: number; children: number[]; infants: number };

/** 어른·아이(2~11살)·유아(2살 미만). 나이를 모르는 아이(-1)는 아이로, 12살 이상은 어른으로 셈 */
export function partyOf(c: TripConditions): Party {
  const kids = c.children;
  const adultsFromKids = kids.filter((a) => a >= 12).length;
  const total = c.travelers ?? (c.adults ?? 1) + kids.length;
  const adults = Math.max(1, (c.adults ?? Math.max(1, total - kids.length)) + adultsFromKids);
  const children = kids.filter((a) => a < 0 || (a >= 2 && a < 12)).map((a) => (a < 0 ? 8 : a));
  const infants = kids.filter((a) => a >= 0 && a < 2).length;
  return { adults, children, infants };
}

function partyText(p: Party): string {
  const kids = p.children.length + p.infants;
  return kids ? `어른 ${p.adults}·아이 ${kids}` : `${p.adults}명`;
}

/** 방 수: 어른 2명에 방 하나(예산 탭 숙소 계산과 같음) */
const roomsOf = (p: Party) => Math.max(1, Math.ceil(p.adults / 2));

// ── 날짜 ────────────────────────────────────────────────

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const mdw = (d: string) => `${md(d)}(${WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;
const compact = (d: string) => d.replaceAll('-', '');
/** 스카이스캐너 날짜: 270115 */
const yymmdd = (d: string) => compact(d).slice(2);

/** 가는 날·오는 날(편 날짜가 있으면 그 날) */
function flightDates(c: TripConditions): { out: string; back: string } | null {
  const out = c.outbound?.date ?? c.startDate;
  const back = c.inbound?.date ?? c.endDate;
  return out && back && back >= out ? { out, back } : null;
}

/**
 * 숙소 체크인·체크아웃. 체크아웃은 마지막 날, 체크인은 거기서 박수만큼 앞(밤 비행기로 첫날을 비행기에서 보내면 하루 늦게).
 * 박수가 없거나 0이면 null(당일치기)
 */
export function stayDates(c: TripConditions): { checkIn: string; checkOut: string; nights: number } | null {
  if (!c.startDate || !c.endDate) return null;
  const span = daysBetween(c.startDate, c.endDate);
  const nights = Math.min(span, c.nights ?? span);
  if (nights <= 0) return null;
  return { checkIn: addDays(c.endDate, -nights), checkOut: c.endDate, nights };
}

// ── 사이트별 주소 ──────────────────────────────────────────

const q = (params: Record<string, string | number>) =>
  Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');

/** 네이버 항공권: /flights/international/ICN-TYO:city-20270115/TYO:city-ICN-20270117?adult=2&child=1&infant=0&fareType=Y */
export function naverFlightUrl(o: { from: string; to: string; out: string; back: string; party: Party; domestic: boolean }): string {
  const path = `${o.domestic ? 'domestic' : 'international'}/${o.from}-${o.to}-${compact(o.out)}/${o.to}-${o.from}-${compact(o.back)}`;
  return `https://flight.naver.com/flights/${path}?${q({ adult: o.party.adults, child: o.party.children.length, infant: o.party.infants, fareType: o.domestic ? 'YC' : 'Y' })}`;
}

/** 스카이스캐너: /transport/flights/icn/tyoa/270115/270117/?adultsv2=2&childrenv2=5|8 (아이 나이를 |로, 유아는 0살) */
export function skyscannerUrl(o: { from: string; to: string; out: string; back: string; party: Party }): string {
  const ages = [...o.party.children, ...Array(o.party.infants).fill(0)];
  const params: Record<string, string | number> = { adultsv2: o.party.adults, cabinclass: 'economy', rtn: 1 };
  if (ages.length) params.childrenv2 = ages.join('|');
  return `https://www.skyscanner.co.kr/transport/flights/${o.from}/${o.to}/${yymmdd(o.out)}/${yymmdd(o.back)}/?${q(params)}`;
}

type Stay = { keyword: string; checkIn: string; checkOut: string; party: Party };

/** 아고다(해외): 도시 ID로만 검색됨(이름 검색 주소는 첫 화면으로 돌아감) */
export function agodaUrl(cityId: number, s: Omit<Stay, 'keyword'>): string {
  const ages = [...s.party.children, ...Array(s.party.infants).fill(1)];
  const params: Record<string, string | number> = { city: cityId, checkIn: s.checkIn, checkOut: s.checkOut, rooms: roomsOf(s.party), adults: s.party.adults, children: ages.length };
  if (ages.length) params.childages = ages.join(',');
  return `https://www.agoda.com/ko-kr/search?${q(params)}`;
}

/** 부킹닷컴(해외): 검색어(지역 이름 가능)·날짜·인원·방 */
export function bookingComUrl(s: Stay): string {
  const ages = [...s.party.children, ...Array(s.party.infants).fill(1)];
  const base = q({ ss: s.keyword, checkin: s.checkIn, checkout: s.checkOut, group_adults: s.party.adults, group_children: ages.length, no_rooms: roomsOf(s.party) });
  return `https://www.booking.com/searchresults.ko.html?${base}${ages.map((a) => `&age=${a}`).join('')}`;
}

/** 야놀자(국내, NOL): 검색어·날짜. 인원은 주소로 못 넘겨 사이트 기본(어른 2) */
export function yanoljaUrl(s: Omit<Stay, 'party'>): string {
  return `https://nol.yanolja.com/results?${q({ keyword: s.keyword, checkInDate: s.checkIn, checkOutDate: s.checkOut })}`;
}

/** 여기어때(국내): 검색어·날짜·인원 */
export function yeogiUrl(s: Stay): string {
  return `https://www.yeogi.com/domestic-accommodations?${q({ keyword: s.keyword, checkIn: s.checkIn, checkOut: s.checkOut, personal: s.party.adults + s.party.children.length + s.party.infants })}`;
}

export const myRealTripUrl = (keyword: string) => `https://www.myrealtrip.com/search?${q({ q: keyword })}`;
export const klookUrl = (keyword: string) => `https://www.klook.com/ko/search/result/?${q({ query: keyword })}`;

/** 기차·버스는 날짜를 주소로 넘길 수 없어 예매 첫 화면으로 */
const KORAIL: BookingSite = { id: 'korail', name: '코레일', url: 'https://www.korail.com/', prefilled: false };
const SRT: BookingSite = { id: 'srt', name: 'SRT', url: 'https://etk.srail.kr/', prefilled: false };
const KOBUS: BookingSite = { id: 'kobus', name: '고속버스 예매', url: 'https://www.kobus.co.kr/main.do', prefilled: false };

// ── 예약 탭 ──────────────────────────────────────────────

/**
 * 예약 탭 항목: 항공권(아직 없을 때) → 숙소(아직 안 잡았을 때) → KTX·고속버스(국내) → 투어·입장권.
 * lodgingArea: 일정이 고른 숙소 지역(있으면 숙소 검색어에 붙임)
 */
export function tripBooking(c: TripConditions, lodgingArea: string | null = null): TripBooking {
  const items: BookingItem[] = [];
  const dest = c.destination;
  if (!dest) return { items };
  const party = partyOf(c);
  const people = partyText(party);

  // 항공권
  const fd = flightDates(c);
  if (needsFlight(c) && c.flight === 'need' && fd) {
    const to = FLIGHT_CODE[dest.city];
    const from = ORIGIN_CODE.find(([re]) => re.test(c.origin ?? ''))?.[1] ?? (dest.isDomestic ? { naver: 'GMP', sky: 'gmp', name: '김포' } : { naver: 'ICN', sky: 'icn', name: '인천' });
    const meta = `${from.name} ↔ ${dest.city} · ${mdw(fd.out)}–${mdw(fd.back)} · ${people}`;
    if (to && to.naver !== from.naver) {
      items.push({
        kind: 'flight', title: '항공권', meta, budgetKey: 'flight', note: null,
        sites: [
          { id: 'naver_flight', name: '네이버 항공권', url: naverFlightUrl({ from: from.naver, to: to.naver, out: fd.out, back: fd.back, party, domestic: dest.isDomestic }), prefilled: true },
          { id: 'skyscanner', name: '스카이스캐너', url: skyscannerUrl({ from: from.sky, to: to.sky, out: fd.out, back: fd.back, party }), prefilled: true },
        ],
      });
    } else {
      items.push({ kind: 'flight', title: '항공권', meta, budgetKey: 'flight', note: '이 여행지는 공항 검색을 채워 드릴 수 없어요. 사이트에서 골라 주세요.', sites: [{ id: 'naver_flight', name: '네이버 항공권', url: 'https://flight.naver.com/', prefilled: false }] });
    }
  }

  // 숙소
  const stay = stayDates(c);
  if (stay && !c.lodging?.booked) {
    // 숙소 지역은 화면이 보낸 일정에서 올 수 있어 글자인지 보고 길이를 자름(검색어로만 씀)
    const area = typeof lodgingArea === 'string' && lodgingArea.trim() ? lodgingArea.trim().slice(0, 40) : null;
    const keyword = area && !area.includes(dest.city) ? `${dest.city} ${area}` : area ?? dest.city;
    const s: Stay = { keyword, checkIn: stay.checkIn, checkOut: stay.checkOut, party };
    const meta = `${keyword} · ${mdw(stay.checkIn)}–${mdw(stay.checkOut)} · ${stay.nights}박 · ${people}`;
    const sites: BookingSite[] = dest.isDomestic
      ? [
          { id: 'yeogi', name: '여기어때', url: yeogiUrl(s), prefilled: true },
          { id: 'yanolja', name: '야놀자', url: yanoljaUrl(s), prefilled: true },
        ]
      : [
          ...(AGODA_CITY[dest.city] ? [{ id: 'agoda', name: '아고다', url: agodaUrl(AGODA_CITY[dest.city], s), prefilled: true }] : []),
          { id: 'booking', name: '부킹닷컴', url: bookingComUrl({ ...s, keyword: cityInfo(dest.city) && !area ? cityInfo(dest.city)!.nameEn : keyword }), prefilled: true },
        ];
    const note = dest.isDomestic && party.adults + party.children.length + party.infants !== 2 ? '야놀자는 인원을 사이트에서 다시 골라 주세요.' : AGODA_CITY[dest.city] && area ? '아고다는 도시 전체로 열려요. 지역은 사이트에서 골라 주세요.' : null;
    items.push({ kind: 'lodging', title: `숙소 ${stay.nights}박`, meta, budgetKey: 'lodging', note, sites });
  }

  // 국내 KTX·고속버스(서울 출발)
  if (dest.isDomestic && c.startDate && c.endDate && (c.intercityMode === 'ktx' || c.intercityMode === 'express_bus')) {
    const train = c.intercityMode === 'ktx';
    items.push({
      kind: train ? 'train' : 'bus',
      title: train ? 'KTX' : '고속버스',
      meta: `${c.origin ?? '서울'} ↔ ${dest.city} · ${mdw(c.startDate)}–${mdw(c.endDate)} · ${people}`,
      budgetKey: 'intercity',
      note: '예매 사이트는 날짜·역을 미리 채울 수 없어요. 첫 화면에서 골라 주세요.',
      sites: train ? [KORAIL, SRT] : [KOBUS],
    });
  }

  // 투어·입장권: 국내는 마이리얼트립, 해외는 마이리얼트립·클룩
  items.push({
    kind: 'tour', title: '투어·입장권', meta: `${dest.city} 투어·체험·입장권 검색`, budgetKey: null, note: null,
    sites: [
      { id: 'myrealtrip', name: '마이리얼트립', url: myRealTripUrl(dest.city), prefilled: true },
      ...(dest.isDomestic ? [] : [{ id: 'klook', name: '클룩', url: klookUrl(dest.city), prefilled: true }]),
    ],
  });
  return { items };
}
