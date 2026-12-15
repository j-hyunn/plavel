import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseOpenErRates } from '../exchange-parse';
import { latestMidBase, latestShortBase, midCondition, summarizeMid, summarizeShort, toKmaGrid } from './kma';
import { owmCondition, summarizeForecast } from './openweather';
import { inForecastRange } from './range';
import { isWetDay, weatherText } from './types';

describe('2.8 날씨', () => {
  it('위경도 → 기상청 격자', () => {
    assert.deepEqual(toKmaGrid(37.5714, 126.9658), { nx: 60, ny: 127 }); // 서울 종로
    assert.deepEqual(toKmaGrid(33.4996, 126.5312), { nx: 53, ny: 38 }); // 제주시
  });

  it('발표 시각 고르기(한국 시간)', () => {
    // 2026-12-07 09:30 KST = 00:30 UTC
    assert.deepEqual(latestShortBase(new Date('2026-12-07T00:30:00Z')), { baseDate: '20261207', baseTime: '0800' });
    // 01:00 KST → 전날 23시
    assert.deepEqual(latestShortBase(new Date('2026-12-06T16:00:00Z')), { baseDate: '20261206', baseTime: '2300' });
    assert.equal(latestMidBase(new Date('2026-12-07T00:30:00Z')), '202612070600');
    assert.equal(latestMidBase(new Date('2026-12-06T20:00:00Z')), '202612061800');
  });

  it('단기예보 → 하루 날씨', () => {
    const items = [
      { category: 'TMN', fcstDate: '20261208', fcstTime: '0600', fcstValue: '-2' },
      { category: 'TMX', fcstDate: '20261208', fcstTime: '1500', fcstValue: '6' },
      { category: 'SKY', fcstDate: '20261208', fcstTime: '1200', fcstValue: '4' },
      { category: 'PTY', fcstDate: '20261208', fcstTime: '1200', fcstValue: '1' },
      { category: 'POP', fcstDate: '20261208', fcstTime: '1200', fcstValue: '70' },
      { category: 'TMP', fcstDate: '20261209', fcstTime: '1200', fcstValue: '3' },
      { category: 'SKY', fcstDate: '20261209', fcstTime: '1200', fcstValue: '1' },
      { category: 'PTY', fcstDate: '20261209', fcstTime: '1200', fcstValue: '0' },
      // 예보 끝날: 새벽 값만 있음 → 빼야 함(맑음으로 지어내지 않음)
      { category: 'TMP', fcstDate: '20261210', fcstTime: '0000', fcstValue: '4' },
      { category: 'SKY', fcstDate: '20261210', fcstTime: '0000', fcstValue: '4' },
      { category: 'PTY', fcstDate: '20261210', fcstTime: '0000', fcstValue: '0' },
    ];
    const days = summarizeShort(items);
    assert.equal(days.length, 2);
    const [d1, d2] = days;
    assert.deepEqual([d1.date, d1.tempMin, d1.tempMax, d1.precipProb, d1.label], ['2026-12-08', -2, 6, 70, '비']);
    assert.equal(d2.label, '맑음');
  });

  it('중기예보 → 4~10일 뒤', () => {
    const days = summarizeMid(
      '202612070600',
      { wf4Am: '맑음', wf4Pm: '구름많고 비', rnSt4Am: 10, rnSt4Pm: 60, wf8: '흐리고 눈', rnSt8: 70 },
      { taMin4: -3, taMax4: 5, taMin8: -6, taMax8: 1 },
    );
    assert.equal(days[0].date, '2026-12-11');
    assert.equal(days[0].label, '비');
    assert.equal(days[0].precipProb, 60);
    assert.equal(days[1].date, '2026-12-15');
    assert.equal(days[1].condition, 'snow');
    assert.equal(midCondition('구름많고 비/눈'), 'rain_snow');
  });

  it('OpenWeather 3시간 예보 → 현지 날짜별', () => {
    const t0 = Date.parse('2026-12-08T00:00:00Z') / 1000; // 도쿄 09시
    const slot = (h: number, id: number, pop: number, t: number) => ({ dt: t0 + h * 3600, main: { temp: t, temp_min: t - 1, temp_max: t + 1 }, weather: [{ id }], pop });
    const days = summarizeForecast({
      city: { timezone: 9 * 3600 },
      list: [slot(0, 800, 0, 8), slot(3, 500, 0.8, 10), slot(6, 500, 0.9, 9), slot(9, 803, 0.1, 6), slot(15, 800, 0, 2)],
    });
    assert.equal(days[0].date, '2026-12-08');
    assert.equal(days[0].label, '비');
    assert.equal(days[0].precipProb, 90);
    assert.equal(days[0].tempMax, 11);
    assert.equal(days[1].date, '2026-12-09');
    assert.equal(owmCondition(601), 'snow');
    assert.equal(owmCondition(741), 'fog');
  });

  it('예보 범위: 국내 0~10일째, 해외 0~4일째', () => {
    const now = new Date('2026-12-07T03:00:00Z'); // 12시 KST
    assert.equal(inForecastRange('2026-12-17', true, now), true);
    assert.equal(inForecastRange('2026-12-18', true, now), false);
    assert.equal(inForecastRange('2026-12-11', false, now), true);
    assert.equal(inForecastRange('2026-12-12', false, now), false);
    assert.equal(inForecastRange('2026-12-06', true, now), false);
  });
});

describe('2.9 환율', () => {
  it('open.er-api 원화 기준 응답 → 1외화 = 원', () => {
    const r = parseOpenErRates({
      result: 'success',
      base_code: 'KRW',
      time_last_update_unix: 1797206551, // 2026-12-14 00:02 UTC = 한국 9시
      rates: { KRW: 1, USD: 0.000755, JPY: 0.121674, VND: 19.661534, XX: 1 },
    });
    assert.equal(r.date, '2026-12-14');
    assert.deepEqual(r.rates, [
      { currency: 'USD', rateKrw: 1324.503311, name: 'USD' },
      { currency: 'JPY', rateKrw: 8.218683, name: 'JPY' },
      { currency: 'VND', rateKrw: 0.050861, name: 'VND' },
    ]);
    assert.throws(() => parseOpenErRates({ result: 'error', 'error-type': 'unsupported-code' }), /unsupported-code/);
    assert.throws(() => parseOpenErRates({ result: 'success', base_code: 'USD', rates: {} }), /KRW가 아님/);
  });

  it('4.3 일정 탭: 비 소식 고르기와 한 줄 글', () => {
    assert.equal(isWetDay({ condition: 'shower', precipProb: 30 }), true);
    assert.equal(isWetDay({ condition: 'snow', precipProb: null }), true);
    assert.equal(isWetDay({ condition: 'cloudy', precipProb: 60 }), true);
    assert.equal(isWetDay({ condition: 'cloudy', precipProb: 50 }), false);
    assert.equal(isWetDay({ condition: 'fog', precipProb: null }), false);
    assert.equal(weatherText({ label: '비', tempMin: 2.6, tempMax: 8.2, precipProb: 70 }), '비 · 3~8° · 강수 70%');
    assert.equal(weatherText({ label: '맑음', tempMin: null, tempMax: 30, precipProb: 0 }), '맑음 · 최고 30°');
    assert.equal(weatherText({ label: '흐림', tempMin: null, tempMax: null, precipProb: null }), '흐림');
  });
});
