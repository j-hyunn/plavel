import type { PlaceCategory } from './types';

/** 카카오 분류 → 공통 분류. 그룹 코드가 비어 있는 곳도 많아 category_name 첫 단계도 봅니다. */
export function kakaoCategory(groupCode: string | null | undefined, categoryName: string | null | undefined): PlaceCategory {
  switch (groupCode) {
    case 'FD6':
      return '식당';
    case 'CE7':
      return '카페';
    case 'AT4':
    case 'CT1':
      return '관광지';
    case 'AD5':
      return '숙소';
    case 'MT1':
    case 'CS2':
      return '쇼핑';
    case 'SW8':
      return '교통';
  }
  const parts = (categoryName ?? '').split('>').map((s) => s.trim());
  const [top, second] = parts;
  if (top === '음식점') return second === '카페' ? '카페' : '식당';
  if (top === '카페') return '카페';
  if (top === '여행' || top === '문화,예술') return '관광지';
  if (top === '숙박') return '숙소';
  if (top === '쇼핑' || top === '가정,생활') return '쇼핑';
  if (top === '교통,수송') return '교통';
  return '기타';
}

const GOOGLE_RULES: Array<[PlaceCategory, string[]]> = [
  ['카페', ['cafe', 'coffee_shop', 'bakery', 'tea_house', 'dessert_shop', 'cat_cafe', 'dog_cafe', 'ice_cream_shop', 'juice_shop']],
  ['식당', ['restaurant', 'food', 'meal_takeaway', 'meal_delivery', 'bar', 'pub', 'food_court', 'izakaya_restaurant', 'ramen_restaurant', 'sushi_restaurant']],
  ['숙소', ['lodging', 'hotel', 'hostel', 'resort_hotel', 'motel', 'guest_house', 'inn', 'bed_and_breakfast', 'japanese_inn']],
  ['교통', ['airport', 'train_station', 'subway_station', 'bus_station', 'transit_station', 'light_rail_station', 'ferry_terminal', 'international_airport']],
  ['쇼핑', ['shopping_mall', 'department_store', 'market', 'store', 'supermarket', 'clothing_store', 'gift_shop', 'book_store', 'convenience_store']],
  [
    '관광지',
    ['tourist_attraction', 'museum', 'art_gallery', 'park', 'amusement_park', 'aquarium', 'zoo', 'historical_landmark', 'monument', 'church', 'hindu_temple', 'buddhist_temple', 'shinto_shrine', 'beach', 'observation_deck', 'national_park', 'garden', 'point_of_interest', 'landmark', 'cultural_landmark', 'plaza'],
  ],
];

/** 구글 primaryType·types → 공통 분류. primaryType을 먼저 봅니다. */
export function googleCategory(primaryType: string | null | undefined, types: string[] | null | undefined): PlaceCategory {
  const all = [primaryType, ...(types ?? [])].filter(Boolean) as string[];
  for (const t of all) {
    for (const [cat, keys] of GOOGLE_RULES) {
      if (keys.includes(t) || (cat === '식당' && t.endsWith('_restaurant'))) return cat;
    }
  }
  return '기타';
}

/**
 * 구글이 장소가 아니라 지역(도시·동네·행정구역)으로 주는 결과의 types. 예: "교토시"[locality, political],
 * "지우펀"[colloquial_area, political], "Hoi An"[administrative_area_level_2, political]. primaryType이 비어 옵니다.
 */
const GOOGLE_REGION_TYPES = new Set([
  'political', 'country', 'locality', 'postal_town', 'colloquial_area', 'neighborhood',
  'administrative_area_level_1', 'administrative_area_level_2', 'administrative_area_level_3', 'administrative_area_level_4', 'administrative_area_level_5',
  'sublocality', 'sublocality_level_1', 'sublocality_level_2', 'sublocality_level_3', 'sublocality_level_4', 'sublocality_level_5',
]);

/** 구글 결과가 지역인지(types가 모두 지역 종류). 일정에 넣을 장소가 아님 */
export function isGoogleRegion(primaryType: string | null | undefined, types: string[] | null | undefined): boolean {
  const all = [primaryType, ...(types ?? [])].filter(Boolean) as string[];
  return all.length > 0 && all.every((t) => GOOGLE_REGION_TYPES.has(t));
}

/** 공통 분류 → 카카오 그룹 코드(검색을 좁힐 때). 없으면 undefined */
export function kakaoGroupFor(category: PlaceCategory | null | undefined) {
  return category === '식당' ? 'FD6' : category === '카페' ? 'CE7' : category === '숙소' ? 'AD5' : undefined;
}
