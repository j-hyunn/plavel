/**
 * 예약 탭 검색 링크(4.5): 날짜·도시·인원이 주소에 들어가는지, 빠질 항목은 빠지는지. 네트워크 없음.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emptyConditions, type TripConditions } from '@/lib/agent/conditions';
import { CITIES } from '@/lib/places/cities';
import { partyOf, stayDates, tripBooking } from './links';

function cond(p: Partial<TripConditions>): TripConditions {
  return { ...emptyConditions(), startDate: '2027-01-15', endDate: '2027-01-17', nights: 2, travelers: 2, adults: 2, ...p };
}
const tokyo = { city: '도쿄', country: 'JP', isDomestic: false };
const busan = { city: '부산', country: 'KR', isDomestic: true };

describe('예약 링크', () => {
  it('해외 항공권 아직: 네이버·스카이스캐너에 출발지·도시·날짜·인원', () => {
    const b = tripBooking(cond({ destination: tokyo, flight: 'need', origin: '인천', intercityMode: 'flight', travelers: 3, adults: 2, children: [5] }));
    const f = b.items.find((i) => i.kind === 'flight')!;
    assert.equal(f.sites[0].url, 'https://flight.naver.com/flights/international/ICN-TYO:city-20270115/TYO:city-ICN-20270117?adult=2&child=1&infant=0&fareType=Y');
    assert.equal(f.sites[1].url, 'https://www.skyscanner.co.kr/transport/flights/icn/tyoa/270115/270117/?adultsv2=2&cabinclass=economy&rtn=1&childrenv2=5');
    assert.match(f.meta, /인천 ↔ 도쿄 · 1\/15\(금\)–1\/17\(일\) · 어른 2·아이 1/);
  });

  it('항공권이 있으면 항공 항목 없음, 숙소를 잡았으면 숙소 항목 없음', () => {
    const b = tripBooking(cond({ destination: tokyo, flight: 'have', intercityMode: 'flight', lodging: { booked: true, area: '신주쿠', style: null } }));
    assert.deepEqual(b.items.map((i) => i.kind), ['tour']);
  });

  it('해외 숙소: 아고다 도시 ID와 부킹닷컴 검색어(숙소 지역 포함)', () => {
    const b = tripBooking(cond({ destination: tokyo, flight: 'have', travelers: 3, adults: 3 }), '신주쿠');
    const l = b.items.find((i) => i.kind === 'lodging')!;
    assert.equal(l.title, '숙소 2박');
    assert.equal(l.sites[0].url, 'https://www.agoda.com/ko-kr/search?city=5085&checkIn=2027-01-15&checkOut=2027-01-17&rooms=2&adults=3&children=0');
    assert.match(l.sites[1].url, /ss=%EB%8F%84%EC%BF%84%20%EC%8B%A0%EC%A3%BC%EC%BF%A0&checkin=2027-01-15&checkout=2027-01-17&group_adults=3/);
    assert.match(l.note ?? '', /아고다는 도시 전체/);
  });

  it('국내 KTX 여행: 여기어때·야놀자 숙소, 코레일·SRT(첫 화면), 투어는 마이리얼트립만', () => {
    const b = tripBooking(cond({ destination: busan, intercityMode: 'ktx', origin: '서울' }), '해운대');
    assert.deepEqual(b.items.map((i) => i.kind), ['lodging', 'train', 'tour']);
    const l = b.items[0];
    assert.match(l.sites[0].url, /^https:\/\/www\.yeogi\.com\/domestic-accommodations\?keyword=%EB%B6%80%EC%82%B0%20%ED%95%B4%EC%9A%B4%EB%8C%80&checkIn=2027-01-15&checkOut=2027-01-17&personal=2$/);
    assert.match(l.sites[1].url, /nol\.yanolja\.com\/results\?keyword=.+&checkInDate=2027-01-15&checkOutDate=2027-01-17$/);
    assert.equal(l.note, null);
    assert.ok(b.items[1].sites.every((s) => !s.prefilled));
    assert.deepEqual(b.items[2].sites.map((s) => s.id), ['myrealtrip']);
  });

  it('제주 비행기: 국내선 주소, 김포 기본', () => {
    const b = tripBooking(cond({ destination: { city: '제주', country: 'KR', isDomestic: true }, flight: 'need', intercityMode: 'flight' }));
    assert.match(b.items[0].sites[0].url, /flights\/domestic\/GMP-CJU-20270115\/CJU-GMP-20270117\?adult=2&child=0&infant=0&fareType=YC/);
  });

  it('공항 코드가 없는 도시는 날짜를 못 채우고 첫 화면', () => {
    const b = tripBooking(cond({ destination: { city: '울릉', country: 'KR', isDomestic: true }, flight: 'need', intercityMode: 'flight' }));
    const f = b.items.find((i) => i.kind === 'flight')!;
    assert.equal(f.sites[0].prefilled, false);
  });

  it('당일치기는 숙소 없음, 밤 비행기 3박 5일은 둘째 날 체크인', () => {
    assert.equal(stayDates(cond({ endDate: '2027-01-15', nights: 0 })), null);
    assert.deepEqual(stayDates(cond({ startDate: '2027-01-15', endDate: '2027-01-19', nights: 3 })), { checkIn: '2027-01-16', checkOut: '2027-01-19', nights: 3 });
  });

  it('인원: 2살 미만은 유아, 12살 이상은 어른, 나이 모르면 아이', () => {
    assert.deepEqual(partyOf(cond({ travelers: 5, adults: 2, children: [1, 13, -1] })), { adults: 3, children: [8], infants: 1 });
  });

  it('수집 도시 22곳 해외는 모두 항공·아고다 코드가 있음', () => {
    for (const c of CITIES.filter((x) => !x.isDomestic)) {
      const b = tripBooking(cond({ destination: { city: c.city, country: c.country, isDomestic: false }, flight: 'need', intercityMode: 'flight' }));
      assert.equal(b.items[0].sites[0].prefilled, true, c.city);
      assert.equal(b.items.find((i) => i.kind === 'lodging')!.sites[0].id, 'agoda', c.city);
    }
  });

  it('숙소 지역이 글자가 아니면 도시 이름으로', () => {
    const b = tripBooking(cond({ destination: busan, intercityMode: 'car' }), { x: 1 } as unknown as string);
    assert.match(b.items[0].meta, /^부산 ·/);
  });
});
