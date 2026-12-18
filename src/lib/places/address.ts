/**
 * 화면에 보일 주소. 구글은 한국어로 요청해도 해외 주소가 "…Tokyo 105-0011 일본"처럼
 * 로마자·현지 글자에 한글 나라 이름이 섞여 오므로, 보일 때만 나라 이름과 우편번호를 뗍니다.
 * 저장·도시 거르기(addressToken)에는 원래 주소를 그대로 씁니다.
 */
const COUNTRY = '(?:대한민국|일본|대만|타이완|중국|홍콩|마카오|태국|베트남|필리핀|싱가포르|말레이시아|인도네시아|프랑스|미국|괌|영국|이탈리아|스페인|호주)';
const LEADING = new RegExp(`^${COUNTRY}\\s*,?\\s*`);
const TRAILING = new RegExp(`\\s*,?\\s*${COUNTRY}$`);
/** 일본 우편번호(〒160-0022, 105-0011) */
const JP_POSTAL = /\s*〒?\s*\d{3}-\d{4}\s*/g;

export function displayAddress(address: string | null | undefined): string | null {
  if (!address) return null;
  const s = address
    .trim()
    .replace(LEADING, '')
    .replace(TRAILING, '')
    .replace(JP_POSTAL, ' ')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return s || address;
}
