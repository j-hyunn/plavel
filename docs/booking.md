# 예약 탭 검색 링크 (WBS 4.5)

결정 12: v1은 예약·결제 대행과 제휴 API 없이 예약 사이트의 **검색 결과 링크**로만 보냅니다. 결제는 사용자가 사이트에서 직접 합니다.

- 코드: `src/lib/booking/links.ts`(`tripBooking`), 테스트 `links.test.ts`. AI·외부 호출 없음.
- 일정의 `plan.booking`에 들어갑니다. 새 일정(`assemblePlan`)·수정(`revisePlan`) 때 만들고, `/api/agent/turn`은 차례마다 조건·숙소 지역으로 다시 만듭니다(화면이 보낸 링크는 쓰지 않음).
- 화면: 결과 칸 예약 탭 `src/app/plan/BookingResult.tsx`, 항목 카드 `BookingSearch`. 금액은 예산 탭의 1인 금액을 보여 주기만 합니다.

## 항목

| 항목 | 나오는 때 | 사이트 |
| --- | --- | --- |
| 항공권 | 비행기 여행이고 항공권 "아직" | 네이버 항공권, 스카이스캐너 |
| 숙소 N박 | 1박 이상이고 숙소를 아직 안 잡음 | 국내 여기어때·야놀자, 해외 아고다·부킹닷컴 |
| KTX / 고속버스 | 국내 KTX·고속버스 여행 | 코레일·SRT / 고속버스 통합예매(날짜를 못 채워 첫 화면) |
| 투어·입장권 | 늘 | 마이리얼트립(국내·해외), 클룩(해외) |

- 날짜: 항공은 가는 편·오는 편 날짜(없으면 여행 첫날·마지막 날). 숙소 체크아웃은 마지막 날, 체크인은 거기서 박수만큼 앞(밤 비행기로 첫날을 비행기에서 보내면 하루 늦게).
- 인원: 어른·아이(2~11살)·유아(2살 미만). 12살 이상은 어른, 나이를 모르는 아이는 8살로 넘김. 방은 어른 2명에 하나(예산 탭과 같음).
- 숙소 검색어: 일정이 고른 숙소 지역이 있으면 "도시 지역"(예: 도쿄 신주쿠). 아고다는 도시 ID로만 열려서 도시 전체.

## 주소 형식과 확인

2026-12-16 Playwright(크롬)로 날짜·도시·인원이 채워진 검색 결과가 열리는지 확인했습니다. 사이트가 주소를 바꾸면 링크가 깨지므로(PRD: 깨짐률 1% 미만) 분기마다 다시 확인합니다.

| 사이트 | 주소 | 확인 |
| --- | --- | --- |
| 네이버 항공권 | `flight.naver.com/flights/international/ICN-TYO:city-20270115/TYO:city-ICN-20270117?adult=2&child=1&infant=0&fareType=Y` (국내선은 `domestic`, `fareType=YC`) | 됨. 도시 코드 `TYO:city`·`OSA:city`·`SPK:city`·`TPE:city`·`BKK:city`·`PAR:city`·`SEL:city`는 "모든 공항" |
| 스카이스캐너 | `skyscanner.co.kr/transport/flights/icn/tyoa/270115/270117/?adultsv2=2&childrenv2=5\|8&cabinclass=economy&rtn=1` | 자동 확인 불가(봇 차단 화면). 사람 브라우저로 확인 필요 |
| 아고다 | `agoda.com/ko-kr/search?city=5085&checkIn=…&checkOut=…&rooms=1&adults=2&children=1&childages=5` | 됨. 이름 검색(`textToSearch`)은 첫 화면으로 돌아가서 도시 ID 표(`AGODA_CITY`, 아고다 검색 제안 API로 찾음)를 씀 |
| 부킹닷컴 | `booking.com/searchresults.ko.html?ss=도쿄 신주쿠&checkin=…&checkout=…&group_adults=2&group_children=1&age=5&no_rooms=1` | 됨. 한글 지역 이름도 찾음 |
| 여기어때 | `yeogi.com/domestic-accommodations?keyword=부산&checkIn=…&checkOut=…&personal=2` | 됨 |
| 야놀자(NOL) | `nol.yanolja.com/results?keyword=부산&checkInDate=…&checkOutDate=…` | 됨(검색어·날짜). 인원은 주소로 못 넘겨 사이트 기본(어른 2) → 2명이 아니면 안내 문구 |
| 마이리얼트립 | `myrealtrip.com/search?q=도쿄` | 됨 |
| 클룩 | `klook.com/ko/search/result/?query=도쿄` | 자동 확인 불가(403). 사람 브라우저로 확인 필요 |
| 코레일·SRT·고속버스 | `korail.com`, `etk.srail.kr`, `kobus.co.kr/main.do` | 첫 화면만(날짜·역을 주소로 못 넘김) |

## 아직 안 하는 것

- 예약 링크 클릭 기록: 이벤트 표(5.4)가 생기면 6.11에서 `BookingSearch`의 `onOpen`으로 남깁니다.
- 항공·숙소 후보 2~3개와 추천 이유: ENG-106(숙소 후보)에서.
- 일정 속 투어 자리(PRD "일정 속 투어"), 사전 예약이 필요한 식당·체험 모아 보기.
