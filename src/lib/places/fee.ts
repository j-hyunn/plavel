import { cleanTourText } from './hours';

/**
 * TourAPI 입장료 글 읽기 (WBS 3.5, 예산의 입장료). 사람이 쓴 글이라 확실히 읽히는 것만 금액으로 만들고,
 * 애매하면 null(예산은 표의 대략값으로)을 돌려줍니다. 틀린 금액보다 대략값이 낫습니다(영업시간 글 읽기와 같은 원칙).
 *
 * 어디에 있나(2026-12-14 호출로 확인):
 *  - 관광지(12): 상세정보 detailInfo2의 "입장료" 줄. 예: 동궁과 월지 "[개인] - 어른 3,000원 - 군인·청소년 2,000원…", 불국사 "무료"
 *  - 문화시설(14): 소개정보 usefee. 예: 씨라이프부산 "- 대인(14세 이상) 32,000원- 소인… 27,500원", 국립경주박물관 "무료 (상설전시관…)"
 *  - 레포츠(28): 소개정보 usefeeleports
 * 식당 대표 메뉴(firstmenu)는 메뉴 이름만 있고, 숙박 객실 요금 칸은 0으로 비어 있는 곳이 많아 쓰지 않습니다.
 */

/** "대인(14세 이상) 32,000원"처럼 괄호 안 나이는 건너뜀 */
const ADULT = /(?:어른|성인|대인|일반|개인)\s*(?:\([^)]*\))?[^0-9\n]{0,15}?([\d,]{3,})\s*원/;
const WON = /([\d,]{3,})\s*원/g;

/** 어른 1명 입장료(원). 무료면 0, 못 읽으면 null */
export function parseTourFee(text: string | null | undefined): number | null {
  const t = cleanTourText(text);
  if (!t) return null;
  // 맨 앞(또는 첫 [구역] 바로 뒤)이 무료면 무료. "[대릉원] 무료 [천마총] 성인 3,000원"은 대릉원 자체가 무료
  if (/^(\[[^\]]*\]\s*[-·]?\s*)?(입장\s*)?무료/.test(t)) return 0;
  const adult = ADULT.exec(t);
  if (adult) return Number(adult[1].replace(/,/g, ''));
  const amounts = [...t.matchAll(WON)].map((m) => Number(m[1].replace(/,/g, '')));
  // 금액이 하나뿐이면 그것(여러 개인데 누구 값인지 모르면 못 읽음)
  if (amounts.length === 1) return amounts[0];
  if (/무료/.test(t) && !amounts.length) return 0;
  return null;
}
