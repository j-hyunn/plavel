import type { LatLng } from './types';

/**
 * 수집 도시 22곳(결정 13)의 위치·검색 범위·날씨 지역 코드·통화.
 * 장소 연결(2.6)은 이 범위 밖 결과를 버리고, 날씨(2.8)·환율(2.9)도 여기서 도시별 값을 찾습니다.
 * 목록에 없는 도시는 범위 검사 없이 이름만으로 찾습니다.
 */
export type CityInfo = {
  city: string;
  isDomestic: boolean;
  /** 구글 검색에 붙일 영어 이름 */
  nameEn: string;
  center: LatLng;
  /** 이 반경(km) 밖 검색 결과는 다른 곳으로 봅니다 */
  radiusKm: number;
  /** ISO 국가 코드 */
  country: string;
  currency: string;
  timeZone: string;
  /** 국내만: 카카오 주소에 이 글자가 들어 있어야 같은 도시로 봄 */
  addressToken?: string;
  /** 국내만: 기상청 중기예보 지역 코드(육상·기온) */
  kmaMidLandRegId?: string;
  kmaMidTaRegId?: string;
};

const KR = { isDomestic: true, country: 'KR', currency: 'KRW', timeZone: 'Asia/Seoul' } as const;

export const CITIES: CityInfo[] = [
  { ...KR, city: '제주', nameEn: 'Jeju', center: { lat: 33.38, lng: 126.55 }, radiusKm: 50, addressToken: '제주', kmaMidLandRegId: '11G00000', kmaMidTaRegId: '11G00201' },
  { ...KR, city: '부산', nameEn: 'Busan', center: { lat: 35.1796, lng: 129.0756 }, radiusKm: 35, addressToken: '부산', kmaMidLandRegId: '11H20000', kmaMidTaRegId: '11H20201' },
  { ...KR, city: '강릉', nameEn: 'Gangneung', center: { lat: 37.7519, lng: 128.8761 }, radiusKm: 30, addressToken: '강릉', kmaMidLandRegId: '11D20000', kmaMidTaRegId: '11D20501' },
  { ...KR, city: '경주', nameEn: 'Gyeongju', center: { lat: 35.8562, lng: 129.2247 }, radiusKm: 30, addressToken: '경주', kmaMidLandRegId: '11H10000', kmaMidTaRegId: '11H10701' },
  { ...KR, city: '여수', nameEn: 'Yeosu', center: { lat: 34.7604, lng: 127.6622 }, radiusKm: 30, addressToken: '여수', kmaMidLandRegId: '11F20000', kmaMidTaRegId: '11F20401' },
  { ...KR, city: '서울', nameEn: 'Seoul', center: { lat: 37.5665, lng: 126.978 }, radiusKm: 30, addressToken: '서울', kmaMidLandRegId: '11B00000', kmaMidTaRegId: '11B10101' },
  { ...KR, city: '전주', nameEn: 'Jeonju', center: { lat: 35.8242, lng: 127.148 }, radiusKm: 25, addressToken: '전주', kmaMidLandRegId: '11F10000', kmaMidTaRegId: '11F10201' },
  { ...KR, city: '속초', nameEn: 'Sokcho', center: { lat: 38.207, lng: 128.5918 }, radiusKm: 25, addressToken: '속초', kmaMidLandRegId: '11D20000', kmaMidTaRegId: '11D20401' },

  { city: '도쿄', isDomestic: false, nameEn: 'Tokyo', center: { lat: 35.6812, lng: 139.7671 }, radiusKm: 50, country: 'JP', currency: 'JPY', timeZone: 'Asia/Tokyo' },
  { city: '오사카', isDomestic: false, nameEn: 'Osaka', center: { lat: 34.6937, lng: 135.5023 }, radiusKm: 50, country: 'JP', currency: 'JPY', timeZone: 'Asia/Tokyo' },
  { city: '후쿠오카', isDomestic: false, nameEn: 'Fukuoka', center: { lat: 33.5902, lng: 130.4017 }, radiusKm: 40, country: 'JP', currency: 'JPY', timeZone: 'Asia/Tokyo' },
  { city: '삿포로', isDomestic: false, nameEn: 'Sapporo', center: { lat: 43.0618, lng: 141.3545 }, radiusKm: 50, country: 'JP', currency: 'JPY', timeZone: 'Asia/Tokyo' },
  { city: '오키나와', isDomestic: false, nameEn: 'Okinawa', center: { lat: 26.45, lng: 127.85 }, radiusKm: 80, country: 'JP', currency: 'JPY', timeZone: 'Asia/Tokyo' },
  { city: '타이베이', isDomestic: false, nameEn: 'Taipei', center: { lat: 25.033, lng: 121.5654 }, radiusKm: 40, country: 'TW', currency: 'TWD', timeZone: 'Asia/Taipei' },
  { city: '방콕', isDomestic: false, nameEn: 'Bangkok', center: { lat: 13.7563, lng: 100.5018 }, radiusKm: 45, country: 'TH', currency: 'THB', timeZone: 'Asia/Bangkok' },
  { city: '다낭', isDomestic: false, nameEn: 'Da Nang', center: { lat: 16.0544, lng: 108.2022 }, radiusKm: 40, country: 'VN', currency: 'VND', timeZone: 'Asia/Ho_Chi_Minh' },
  { city: '나트랑', isDomestic: false, nameEn: 'Nha Trang', center: { lat: 12.2388, lng: 109.1967 }, radiusKm: 35, country: 'VN', currency: 'VND', timeZone: 'Asia/Ho_Chi_Minh' },
  { city: '세부', isDomestic: false, nameEn: 'Cebu', center: { lat: 10.3157, lng: 123.8854 }, radiusKm: 60, country: 'PH', currency: 'PHP', timeZone: 'Asia/Manila' },
  { city: '홍콩', isDomestic: false, nameEn: 'Hong Kong', center: { lat: 22.3193, lng: 114.1694 }, radiusKm: 40, country: 'HK', currency: 'HKD', timeZone: 'Asia/Hong_Kong' },
  { city: '싱가포르', isDomestic: false, nameEn: 'Singapore', center: { lat: 1.3521, lng: 103.8198 }, radiusKm: 35, country: 'SG', currency: 'SGD', timeZone: 'Asia/Singapore' },
  { city: '파리', isDomestic: false, nameEn: 'Paris', center: { lat: 48.8566, lng: 2.3522 }, radiusKm: 45, country: 'FR', currency: 'EUR', timeZone: 'Europe/Paris' },
  { city: '괌', isDomestic: false, nameEn: 'Guam', center: { lat: 13.4443, lng: 144.7937 }, radiusKm: 40, country: 'GU', currency: 'USD', timeZone: 'Pacific/Guam' },
];

const byName = new Map(CITIES.map((c) => [c.city, c]));

export function cityInfo(city: string | null | undefined): CityInfo | undefined {
  return city ? byName.get(city) : undefined;
}
