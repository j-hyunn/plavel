/**
 * 장소·경로 규칙 테스트 (WBS 2.1~2.4, 2.6). 네트워크 없이 공급자 응답 예시로 확인합니다.
 * 실행: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { googleCategory, isGoogleRegion, kakaoCategory } from './category';
import { cityInfo } from './cities';
import { fromPlaceRow, toPlaceRow } from './db';
import { findDomesticByGoogle, findDomesticPlace, findOverseasPlace, prepareInput, sameStoredPlace, type Searchers } from './find';
import { distanceM, estimatedTransitLeg, walkingLeg } from './geo';
import { fromGoogle, GoogleSearchBudget, googleOpeningHours, isRegionPlace, parseGoogleRoute } from './google';
import { checkOpen, parseClosedDays, parseTourHours } from './hours';
import { fromKakao, parseKakaoTransit, parseKakaoWalk, type KakaoDocument } from './kakao';
import { branchArea, editDistance, genericNameReason, nameSimilarity, pickBest } from './match';
import type { Place } from './types';

const kakaoDoc: KakaoDocument = {
  id: '26338954',
  place_name: '카카오프렌즈 코엑스점',
  category_name: '가정,생활 > 문구,사무용품 > 디자인문구 > 카카오프렌즈',
  category_group_code: '',
  category_group_name: '',
  phone: '02-6002-1880',
  address_name: '서울 강남구 삼성동 159',
  road_address_name: '서울 강남구 영동대로 513',
  x: '127.05902969025047',
  y: '37.51207412593136',
  place_url: 'http://place.map.kakao.com/26338954',
};

describe('2.1 공통 장소 형식', () => {
  it('카카오 → 공통 형식', () => {
    const p = fromKakao(kakaoDoc, '서울');
    assert.equal(p.provider, 'kakao');
    assert.equal(p.providerPlaceId, '26338954');
    assert.equal(p.address, '서울 강남구 영동대로 513');
    assert.deepEqual(p.location, { lat: 37.51207412593136, lng: 127.05902969025047 });
    assert.equal(p.category, '쇼핑');
    assert.equal(p.openingHours, null);
    assert.equal(p.isDomestic, true);
  });

  it('구글 → 공통 형식(평점·가격·영업시간 포함)', () => {
    const p = fromGoogle(
      {
        id: 'ChIJ51cu8IcbXWARiRtXIothAS4',
        displayName: { text: '이치란 라멘 시부야점', languageCode: 'ko' },
        formattedAddress: '일본 도쿄도 시부야구',
        location: { latitude: 35.6614, longitude: 139.7006 },
        types: ['ramen_restaurant', 'restaurant', 'food'],
        primaryType: 'ramen_restaurant',
        rating: 4.4,
        userRatingCount: 12000,
        priceLevel: 'PRICE_LEVEL_MODERATE',
        regularOpeningHours: {
          periods: [1, 2, 3, 4, 5].map((d) => ({ open: { day: d, hour: 10, minute: 0 }, close: { day: d, hour: 22, minute: 0 } })),
          weekdayDescriptions: ['월요일: 오전 10:00~오후 10:00'],
        },
      },
      '도쿄',
    );
    assert.equal(p.category, '식당');
    assert.equal(p.priceLevel, 2);
    assert.equal(p.rating, 4.4);
    assert.equal(p.openingHours?.periods.length, 5);
    assert.deepEqual(p.openingHours?.closedDays, [0, 6]);
    assert.equal(p.isDomestic, false);
  });

  it('구글 24시간 영업', () => {
    const h = googleOpeningHours({ periods: [{ open: { day: 0, hour: 0, minute: 0 } }] });
    assert.equal(h?.alwaysOpen, true);
  });

  it('구글 장소는 DB에 장소 ID·좌표만(약관), 이름은 우리 이름', () => {
    const g: Place = { provider: 'google', providerPlaceId: 'abc', name: '구글 이름', category: '카페', location: { lat: 1, lng: 2 }, isDomestic: false, rating: 4.5, address: '주소', phone: '010' };
    const row = toPlaceRow(g, { ownName: { name: '영상 이름', nameLocal: 'Local' } });
    assert.equal(row.name, '영상 이름');
    assert.equal(row.address, null);
    assert.equal(row.phone, null);
    assert.equal(row.lat, 1);
    const back = fromPlaceRow({ ...row, lat: null });
    assert.equal(back, null, '좌표가 지워졌으면 다시 받아야 함');
  });

  it('카카오 장소는 DB 왕복해도 같은 모양', () => {
    const p = fromKakao(kakaoDoc, '서울');
    const back = fromPlaceRow(toPlaceRow(p));
    assert.equal(back?.name, p.name);
    assert.equal(back?.category, p.category);
    assert.deepEqual(back?.location, p.location);
    assert.equal(back?.categoryDetail, p.categoryDetail);
  });

  it('분류 맞추기', () => {
    assert.equal(kakaoCategory('FD6', '음식점 > 한식'), '식당');
    assert.equal(kakaoCategory('', '음식점 > 카페 > 커피전문점'), '카페');
    assert.equal(kakaoCategory('', '여행 > 관광,명소 > 오름'), '관광지');
    assert.equal(kakaoCategory('', '교통,수송 > 항공 > 공항'), '교통');
    assert.equal(googleCategory('coffee_shop', []), '카페');
    assert.equal(googleCategory(undefined, ['lodging', 'point_of_interest']), '숙소');
    assert.equal(googleCategory('shinto_shrine', []), '관광지');
    assert.equal(googleCategory('international_airport', []), '교통');
  });

  it('구글이 지역으로 준 결과(교토시·지우펀·호이안)는 장소가 아님', () => {
    assert.equal(isGoogleRegion(undefined, ['locality', 'political']), true);
    assert.equal(isGoogleRegion(undefined, ['colloquial_area', 'political']), true);
    assert.equal(isGoogleRegion(undefined, ['administrative_area_level_2', 'political']), true);
    assert.equal(isGoogleRegion(undefined, ['point_of_interest', 'establishment']), false); // 호이안 야시장
    assert.equal(isGoogleRegion('scenic_spot', ['scenic_spot', 'tourist_attraction']), false); // 바나힐
    assert.equal(isGoogleRegion(undefined, []), false);
    const kyoto = fromGoogle({ id: 'k', displayName: { text: '교토시' }, location: { latitude: 35, longitude: 135.7 }, types: ['locality', 'political'] } as never, '오사카');
    assert.equal(isRegionPlace(kyoto), true);
    const shrine = fromGoogle({ id: 's', displayName: { text: '후시미 이나리' }, location: { latitude: 34.9, longitude: 135.7 }, primaryType: 'shinto_shrine', types: ['shinto_shrine'] } as never, '오사카');
    assert.equal(isRegionPlace(shrine), false);
  });
});

describe('이름 비교', () => {
  it('띄어쓰기·표기 차이는 같은 곳', () => {
    assert.equal(nameSimilarity('오설록 티 뮤지엄', '오설록티뮤지엄'), 1);
    assert.equal(nameSimilarity('월정리 해변', '월정리해수욕장'), 1);
    assert.equal(nameSimilarity('제주국제공항', '제주공항'), 1);
    assert.ok(nameSimilarity('별돈별', '별돈별 본점') >= 0.85);
    assert.ok(nameSimilarity('Coffee Nap Roasters Jeju', '커피냅로스터스') < 0.75);
  });

  it('렌터카·렌트카, 마을 이름 "리" 초등학교는 같은 곳', () => {
    assert.equal(nameSimilarity('제주엔젤렌터카', '제주엔젤렌트카'), 1);
    assert.equal(nameSimilarity('종달리초등학교', '종달초등학교'), 1);
    assert.equal(branchArea('88버거 서귀포본점'), '서귀포');
    assert.equal(branchArea('픽업커피 애월점'), '애월');
    assert.equal(branchArea('동문시장'), null);
  });

  it('비슷하지 않으면 연결하지 않음', () => {
    const r = pickBest(['명랑스낵'], '식당', [{ item: 1, name: '명동교자', category: '식당', rank: 0 }]);
    assert.equal(r.ok, false);
  });

  it('지점 이름이 달라도 가게 이름이 같으면 연결', () => {
    const r = pickBest(['별돈별 중문점'], '식당', [{ item: 'x', name: '별돈별 본점', category: '식당', rank: 0 }]);
    assert.equal(r.ok, true);
  });
});

describe('2.6 영상 속 장소 찾기', () => {
  const jeju = cityInfo('제주')!;
  const tokyo = cityInfo('도쿄')!;
  const kakaoPlace = (name: string, address: string, category: Place['category'] = '식당'): Place => ({
    provider: 'kakao',
    providerPlaceId: name,
    name,
    category,
    address,
    location: { lat: 33.4, lng: 126.5 },
    isDomestic: true,
  });

  it('국내: 다른 도시의 같은 이름은 버리고 제주 것을 고름', async () => {
    const calls: string[] = [];
    const search: Searchers = {
      kakao: async (q) => {
        calls.push(q);
        return [kakaoPlace('금능해장국', '서울 마포구 어딘가'), kakaoPlace('금능해장국', '제주특별자치도 제주시 한림읍 금능리 1')];
      },
      google: async () => [],
    };
    const r = await findDomesticPlace({ nameKo: '금능해장국', category: '식당' }, jeju, search);
    assert.equal(r.ok, true);
    if (r.ok) assert.match(r.place.address ?? '', /제주/);
    assert.deepEqual(calls, ['제주 금능해장국']);
  });

  it('국내: 제주 밖에만 같은 이름이 있으면 다른 지역 장소(김포공항 등)', async () => {
    const search: Searchers = { kakao: async () => [kakaoPlace('김포국제공항', '서울 강서구 하늘길 112', '교통')], google: async () => [] };
    const r = await findDomesticPlace({ nameKo: '김포 국제공항', category: '교통' }, jeju, search);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.elsewhere, '서울 강서구 김포국제공항');
    const r3 = await findDomesticPlace({ nameKo: '김포공항', category: '교통' }, jeju, { kakao: async () => [kakaoPlace('김포국제공항 국내선', '서울 강서구 하늘길 76', '교통')], google: async () => [] });
    assert.equal(!r3.ok && r3.elsewhere, '서울 강서구 김포국제공항 국내선');
    // 이름이 다르면 다른 지역으로 보지 않음(그냥 못 찾음)
    const r2 = await findDomesticPlace({ nameKo: '우운치', category: '식당' }, jeju, { kakao: async () => [kakaoPlace('우운', '서울 마포구 1')], google: async () => [] });
    assert.equal(!r2.ok && r2.elsewhere, undefined);
  });

  it('일반 명칭은 찾지 않고 제외, 현지 이름이 실제 이름이면 그걸로 찾음', () => {
    for (const n of ['숙소', '애월 숙소', '브런치 카페', '서귀포 바다', '카페', '씨유(CU) 제주']) {
      assert.ok('skip' in prepareInput({ nameKo: n, nameLocal: 'Accommodation' }, jeju), n);
    }
    for (const n of ['제주 국제공항', '제주 공항', '사계바다', '돌담길 고깃집', '해운대 해수욕장', '봄날 카페', '88버거 서귀포본점', '제주 올레시장', 'GS25 성산일출봉점']) {
      assert.equal(genericNameReason(n, ['제주']), null, n);
    }
    const p = prepareInput({ nameKo: '숙소', nameLocal: '스테이인터뷰 제주' }, jeju);
    assert.equal('input' in p && p.input.nameKo, '스테이인터뷰 제주');
  });

  it('국내: 지점 표시 때문에 검색이 안 되면 지점을 떼고, 그 지역 지점만 받음', async () => {
    const search: Searchers = {
      kakao: async (q) =>
        q === '88버거' ? [kakaoPlace('88버거 제주공항점', '제주특별자치도 제주시 오광로 120'), kakaoPlace('88버거', '제주특별자치도 서귀포시 동문로 63')] : [],
      google: async () => [],
    };
    const r = await findDomesticPlace({ nameKo: '88버거 서귀포본점', category: '식당' }, jeju, search);
    assert.equal(r.ok && r.place.address, '제주특별자치도 서귀포시 동문로 63');

    const other: Searchers = { kakao: async (q) => (q === '크랩잭' ? [kakaoPlace('크랩잭 제주공항점', '제주특별자치도 제주시 서해안로 1')] : []), google: async () => [] };
    const r2 = await findDomesticPlace({ nameKo: '크랩잭 애월점', category: '식당' }, jeju, other);
    assert.equal(r2.ok, false);
  });

  it('국내: 카카오가 못 찾으면 구글로(제주 안·이름 같은 곳만)', async () => {
    const g = (name: string, lat: number, lng: number): Place => ({ provider: 'google', providerPlaceId: name, name, category: '관광지', location: { lat, lng }, isDomestic: false });
    const queries: string[] = [];
    const search: Searchers = {
      kakao: async () => [],
      google: async (q) => {
        queries.push(q);
        return [g('김포국제공항', 37.56, 126.8), g('성이시돌목장', 33.35, 126.31)];
      },
    };
    const r = await findDomesticByGoogle({ nameKo: '성이시돌목장', category: '관광지' }, jeju, search);
    assert.equal(r.ok && r.place.name, '성이시돌목장');
    assert.deepEqual(queries, ['성이시돌목장 제주']);
    const r2 = await findDomesticByGoogle({ nameKo: '김포국제공항', category: '교통' }, jeju, search);
    assert.equal(r2.ok, false);
    // 시험에서 틀리게 붙었던 경우들
    const one = (p: Place): Searchers => ({ kakao: async () => [], google: async () => [p] });
    for (const [name, cand] of [
      ['포항경주공항', g('제주국제공항', 33.51, 126.49)],
      ['던킨 김포공항점', g('던킨 제주아라점', 33.47, 126.54)],
      ['애온기', g('온기', 33.49, 126.5)],
      ['크랩잭 애월점', { ...g('크랩잭', 33.5, 126.45), address: '대한민국 제주특별자치도 제주시 서해안로 658' }],
      ['스테이대들', g('스테이 아델', 33.33, 126.27)],
    ] as Array<[string, Place]>) {
      const r3 = await findDomesticByGoogle({ nameKo: name, category: '식당' }, jeju, one(cand));
      assert.equal(r3.ok, false, name);
    }
    const r4 = await findDomesticByGoogle({ nameKo: '성아시돌목장', category: '관광지' }, jeju, one(g('성 이시돌 목장', 33.35, 126.31)));
    assert.equal(r4.ok, true);
    // 오타 한 글자는 받고, 앞 글자가 둘 이상 다르면(다른 해변) 막음
    const r5 = await findDomesticByGoogle({ nameKo: '김녕해수욕장 해안 산책로', category: '관광지' }, jeju, one(g('함덕해수욕장 해안산책로', 33.54, 126.67)));
    assert.equal(r5.ok, false);
    const r6 = await findDomesticByGoogle({ nameKo: '준미향식당', category: '관광지' }, jeju, one(g('춘미향식당', 33.24, 126.31)));
    assert.equal(r6.ok, true);
    // 구글이 제주 밖에서만 같은 이름을 찾으면 다른 지역 장소
    const r7 = await findDomesticByGoogle({ nameKo: '인천국제공항', category: '교통' }, jeju, one({ ...g('인천국제공항', 37.46, 126.44), address: '대한민국 인천광역시 중구 공항로 272' }));
    assert.equal(!r7.ok && r7.elsewhere, '인천광역시 중구 인천국제공항');
    assert.equal(editDistance('준미향식당', '춘미향식당'), 1);
  });

  it('구글로 찾은 국내 장소가 이미 카카오 장소로 있으면 그쪽을 씀(같은 곳 두 줄 방지)', () => {
    const stored = [
      { id: 'k1', name: '성이시돌목장', lat: 33.3505, lng: 126.3069 },
      { id: 'k2', name: '춘미향식당', lat: 33.2385, lng: 126.3121 },
      { id: 'k3', name: '안경집 서귀포올레시장앞점', lat: 33.2501, lng: 126.5636 },
    ];
    assert.equal(sameStoredPlace({ name: '성 이시돌 목장', location: { lat: 33.3507, lng: 126.3072 } }, ['성아시돌목장'], stored), 'k1');
    assert.equal(sameStoredPlace({ name: '춘미향식당', location: { lat: 33.2387, lng: 126.3125 } }, ['준미향식당'], stored), 'k2');
    // 이름이 다르면 가까워도 다른 곳
    assert.equal(sameStoredPlace({ name: '서귀포 국수마을', location: { lat: 33.2501, lng: 126.5637 } }, [], stored), null);
    // 이름이 같아도 멀면 다른 곳(체인 다른 지점 등)
    assert.equal(sameStoredPlace({ name: '성이시돌목장', location: { lat: 33.45, lng: 126.5 } }, [], stored), null);
  });

  it('해외: 도시 반경 밖 결과는 버림', async () => {
    const far: Place = { provider: 'google', providerPlaceId: 'icn', name: '인천국제공항', category: '교통', location: { lat: 37.46, lng: 126.44 }, isDomestic: false };
    const near: Place = { provider: 'google', providerPlaceId: 'sensoji', name: '센소지', category: '관광지', location: { lat: 35.7148, lng: 139.7967 }, isDomestic: false };
    const search: Searchers = { kakao: async () => [], google: async () => [far, near] };
    const r1 = await findOverseasPlace({ nameKo: '센소지', nameLocal: '浅草寺', category: '관광지' }, tokyo, search);
    assert.equal(r1.ok && r1.place.providerPlaceId, 'sensoji');
    const r2 = await findOverseasPlace({ nameKo: '인천국제공항', nameLocal: 'Incheon International Airport', category: '교통' }, tokyo, {
      kakao: async () => [],
      google: async () => [far],
    });
    assert.equal(r2.ok, false);
  });
});

describe('2.2·2.3 경로', () => {
  it('카카오 대중교통 응답 읽기(문서 예시)', () => {
    const leg = parseKakaoTransit({
      status: 'OK',
      properties: { landingURL: 'https://map.kakao.com/link/by/traffic/x' },
      routes: [
        {
          properties: { type: 'BUS', totalDistance: 5013, totalTime: 2115, transfers: 0, fare: { value: 1350 } },
          steps: [
            { properties: { type: 'WALKING', distance: 200, time: 180, guidance: '정류장까지 걷기' } },
            {
              properties: {
                guidance: '마을 76 (판교역동편 > 성남시청전면)',
                type: 'BUS',
                distance: 4127,
                time: 1158,
                stops: [{ name: '판교역동편' }, { name: '성남시청전면' }],
                vehicles: [{ name: '76', type: '마을' }],
              },
              path: { points: [[127.11316378, 37.3948816], [127.11312974, 37.39488161]] },
            },
          ],
        },
      ],
    });
    assert.equal(leg.mode, 'transit');
    assert.equal(leg.durationSec, 2115);
    assert.deepEqual(leg.fare, { amount: 1350, currency: 'KRW' });
    assert.equal(leg.steps[1].line, '마을 76');
    assert.equal(leg.steps[1].from, '판교역동편');
    assert.equal(leg.path?.length, 2);
  });

  it('카카오 경로 없음 상태는 NoRouteError', () => {
    assert.throws(() => parseKakaoTransit({ status: 'EQUAL_POINTS' }), /경로 없음/);
    assert.throws(() => parseKakaoWalk({ status: 'TOO_FAR_AWAY' }), /경로 없음/);
  });

  it('카카오 도보 응답 읽기', () => {
    const leg = parseKakaoWalk({
      status: 'OK',
      route: { properties: { totalDistance: 4025, totalTime: 3914 }, legs: [{ steps: [{ properties: { distance: 93, time: 84 }, path: { points: [[127.1, 37.3]] } }] }] },
    });
    assert.equal(leg.mode, 'walk');
    assert.equal(leg.distanceM, 4025);
  });

  it('구글 대중교통 응답 읽기(걷기 단계 합치기, 환승 수)', () => {
    const leg = parseGoogleRoute(
      {
        routes: [
          {
            duration: '1800s',
            distanceMeters: 9000,
            polyline: { encodedPolyline: 'abc' },
            legs: [
              {
                steps: [
                  { travelMode: 'WALK', staticDuration: '60s', distanceMeters: 50 },
                  { travelMode: 'WALK', staticDuration: '120s', distanceMeters: 100 },
                  { travelMode: 'TRANSIT', staticDuration: '900s', distanceMeters: 7000, transitDetails: { transitLine: { nameShort: 'G', vehicle: { type: 'SUBWAY' } }, stopDetails: { departureStop: { name: '시부야' }, arrivalStop: { name: '아사쿠사' } } } },
                  { travelMode: 'TRANSIT', staticDuration: '300s', distanceMeters: 1500, transitDetails: { transitLine: { name: '도에이 버스', vehicle: { type: 'BUS' } } } },
                ],
              },
            ],
            travelAdvisory: { transitFare: { currencyCode: 'JPY', units: '280' } },
          },
        ],
      },
      'transit',
    );
    assert.equal(leg.durationSec, 1800);
    assert.equal(leg.steps.length, 3);
    assert.equal(leg.steps[0].durationSec, 180);
    assert.equal(leg.steps[1].mode, 'subway');
    assert.equal(leg.transfers, 1);
    assert.deepEqual(leg.fare, { amount: 280, currency: 'JPY' });
    assert.throws(() => parseGoogleRoute({}, 'transit'), /경로 없음/);
  });

  it('1km 미만은 걸어서 계산(시속 4km, 직선의 1.3배)', () => {
    const a = { lat: 35.6595, lng: 139.7005 };
    const b = { lat: 35.6635, lng: 139.7005 }; // 북쪽 약 445m
    const d = distanceM(a, b);
    assert.ok(d > 430 && d < 460);
    const leg = walkingLeg(a, b);
    assert.equal(leg.source, 'computed');
    assert.ok(Math.abs(leg.durationSec - (d * 1.3) / (4000 / 3600)) < 2);
  });

  it('대중교통으로 물었는데 걷기만 오면 걷기 구간', () => {
    const leg = parseGoogleRoute({ routes: [{ duration: '3420s', distanceMeters: 3800, legs: [{ steps: [{ travelMode: 'WALK', staticDuration: '3420s', distanceMeters: 3800 }] }] }] }, 'transit');
    assert.equal(leg.mode, 'walk');
  });

  it('차량 경로(나트랑 등 대중교통 없는 곳): 택시 한 구간', () => {
    const leg = parseGoogleRoute({ routes: [{ duration: '780s', distanceMeters: 5600, legs: [{ steps: [{ staticDuration: '300s', distanceMeters: 2000 }, { staticDuration: '480s', distanceMeters: 3600 }] }] }] }, 'drive');
    assert.equal(leg.mode, 'drive');
    assert.equal(leg.durationSec, 780);
    assert.deepEqual(leg.steps.map((s) => s.mode), ['car']);
    assert.throws(() => parseGoogleRoute({}, 'drive'), /차량 경로 없음/);
  });

  it('대중교통 추정값(일본 등): 10분 + 시속 25km, 구글 지도 링크', () => {
    const leg = estimatedTransitLeg({ lat: 35.658, lng: 139.7016 }, { lat: 35.7148, lng: 139.7967 });
    assert.equal(leg.source, 'estimate');
    assert.equal(leg.mode, 'transit');
    assert.ok(leg.durationSec > 1800 && leg.durationSec < 3600);
    assert.match(leg.mapUrl ?? '', /travelmode=transit/);
  });

  it('해외 장소 검색 7회 규칙(도시 3 + 식당 4)', () => {
    const b = new GoogleSearchBudget();
    assert.equal([1, 2, 3, 4].map(() => b.take('city')).filter(Boolean).length, 3);
    assert.equal([1, 2, 3, 4, 5].map(() => b.take('restaurant')).filter(Boolean).length, 4);
    assert.equal(b.remaining().total, 0);
  });
});

describe('2.4 영업시간(TourAPI 글 읽기)', () => {
  it('한 가지 시간 + 매주 월요일 휴무', () => {
    const h = parseTourHours('09:00~18:00 (입장마감 17:00)', '매주 월요일');
    assert.deepEqual(h?.closedDays, [1]);
    assert.equal(h?.periods.length, 6);
    assert.equal(checkOpen(h, 1, 600, 660), 'closed');
    assert.equal(checkOpen(h, 2, 600, 660), 'open');
    assert.equal(checkOpen(h, 2, 1050, 1110), 'closed', '17:30~18:30은 18시 넘음');
  });

  it('브레이크 타임은 빼고', () => {
    const h = parseTourHours('11:00~21:00<br>브레이크타임 15:00~17:00', '연중무휴');
    assert.deepEqual(h?.closedDays, []);
    assert.equal(checkOpen(h, 3, 12 * 60, 13 * 60), 'open');
    assert.equal(checkOpen(h, 3, 15 * 60 + 30, 16 * 60), 'closed');
    assert.equal(checkOpen(h, 3, 18 * 60, 19 * 60), 'open');
  });

  it('계절마다 다르면 원문만(방문 전 확인)', () => {
    const h = parseTourHours('하절기 09:00~19:00<br>동절기 09:00~17:00', '');
    assert.equal(h?.periods.length, 0);
    assert.equal(checkOpen(h, 3, 600, 660), 'unknown');
    assert.ok(h?.text?.[0].includes('하절기'));
  });

  it('자정 넘김·24시간·정보 없음', () => {
    const late = parseTourHours('18:00~익일 02:00', '');
    assert.equal(checkOpen(late, 5, 23 * 60, 24 * 60 + 30), 'open');
    assert.equal(checkOpen(late, 6, 60, 90), 'open', '금요일 밤에 열어 토요일 새벽 1시');
    assert.equal(parseTourHours('24시간 운영', '')?.alwaysOpen, true);
    assert.equal(parseTourHours('', ''), null);
    assert.equal(checkOpen(null, 1, 0, 60), 'unknown');
  });

  it('쉬는 날 글 읽기', () => {
    assert.deepEqual(parseClosedDays('매주 화, 수요일'), [2, 3]);
    assert.deepEqual(parseClosedDays('둘째, 넷째 주 월요일'), undefined);
    assert.deepEqual(parseClosedDays('1월 1일, 설·추석 당일'), undefined);
  });
});

describe('화면용 주소(displayAddress)', () => {
  it('해외 주소의 나라 이름·우편번호를 뗌', async () => {
    const { displayAddress } = await import('./address');
    assert.equal(displayAddress('4-chōme-2-8 Shibakōen, Minato City, Tokyo 105-0011 일본'), '4-chōme-2-8 Shibakōen, Minato City, Tokyo');
    assert.equal(displayAddress('일본 〒160-0022 Tokyo, Shinjuku City, Shinjuku, 3-chōme−32−２ モトビル B1F'), 'Tokyo, Shinjuku City, Shinjuku, 3-chōme−32−２ モトビル B1F');
    assert.equal(displayAddress('서울 중구 세종대로 110'), '서울 중구 세종대로 110');
    assert.equal(displayAddress(null), null);
  });
});
