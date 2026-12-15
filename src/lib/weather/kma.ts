import 'server-only';
import { serverEnv } from '@/lib/env';
import { CONDITION_LABEL, CONDITION_RANK, type DailyWeather, type WeatherCondition } from './types';

/**
 * 기상청 예보(국내, 공공데이터포털) — 단기예보(오늘~3일 뒤) + 중기예보(4~10일 뒤)
 * 단기: VilageFcstInfoService_2.0/getVilageFcst (격자 nx·ny)
 * 중기: MidFcstInfoService/getMidLandFcst(하늘·강수확률, 육상 지역 코드) + getMidTa(기온, 도시 코드)
 * 키: KMA_API_KEY(비우면 TOUR_API_KEY — 같은 공공데이터포털 계정 키). 두 서비스 모두 활용 신청 필요.
 */
const SHORT = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst';
const MID = 'https://apis.data.go.kr/1360000/MidFcstInfoService';

export class KmaError extends Error {}

function key() {
  const k = serverEnv().kmaApiKey;
  if (!k) throw new KmaError('KMA_API_KEY(또는 TOUR_API_KEY)가 없습니다');
  return k.includes('%') ? decodeURIComponent(k) : k;
}

/** 위경도 → 기상청 격자(nx, ny). 기상청 Lambert 정각원추도법 공식 그대로 */
export function toKmaGrid(lat: number, lng: number) {
  const RE = 6371.00877 / 5.0; // 지구 반경 / 격자 간격(km)
  const DEG = Math.PI / 180;
  const slat1 = 30 * DEG;
  const slat2 = 60 * DEG;
  const olon = 126 * DEG;
  const olat = 38 * DEG;
  let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn;
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = (RE * sf) / Math.pow(ro, sn);
  let ra = Math.tan(Math.PI * 0.25 + lat * DEG * 0.5);
  ra = (RE * sf) / Math.pow(ra, sn);
  let theta = lng * DEG - olon;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return { nx: Math.floor(ra * Math.sin(theta) + 43 + 0.5), ny: Math.floor(ro - ra * Math.cos(theta) + 136 + 0.5) };
}

/** 한국 시간 기준 날짜·시각 조각 */
export function kstParts(d = new Date()) {
  const k = new Date(d.getTime() + 9 * 3600_000);
  const ymd = k.toISOString().slice(0, 10).replaceAll('-', '');
  return { ymd, hour: k.getUTCHours(), minute: k.getUTCMinutes() };
}

/** 가장 최근에 나온 단기예보 발표 시각(02·05·08·11·14·17·20·23시, 10분 뒤부터 조회 가능) */
export function latestShortBase(now = new Date()) {
  const slots = [2, 5, 8, 11, 14, 17, 20, 23];
  const t = new Date(now.getTime() - 10 * 60_000);
  const { ymd, hour } = kstParts(t);
  const h = [...slots].reverse().find((s) => s <= hour);
  if (h === undefined) return { baseDate: kstParts(new Date(t.getTime() - 86_400_000)).ymd, baseTime: '2300' };
  return { baseDate: ymd, baseTime: `${String(h).padStart(2, '0')}00` };
}

/** 가장 최근 중기예보 발표 시각(06·18시) */
export function latestMidBase(now = new Date()) {
  const t = new Date(now.getTime() - 30 * 60_000);
  const { ymd, hour } = kstParts(t);
  if (hour >= 18) return `${ymd}1800`;
  if (hour >= 6) return `${ymd}0600`;
  return `${kstParts(new Date(t.getTime() - 86_400_000)).ymd}1800`;
}

type Item = Record<string, string | number>;

async function get(url: string, params: Record<string, string | number>): Promise<Item[]> {
  const u = new URL(url);
  u.searchParams.set('serviceKey', key());
  u.searchParams.set('dataType', 'JSON');
  u.searchParams.set('pageNo', '1');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  // 예보는 몇 시간마다 바뀌므로 1시간 캐시
  const res = await fetch(u, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let json: {
    response?: { header?: { resultCode?: string; resultMsg?: string }; body?: { items?: { item?: Item[] } } };
    /** 키 미등록 등 게이트웨이 오류는 JSON이어도 이 모양(HTTP 403 등) */
    OpenAPI_ServiceResponse?: { cmmMsgHeader?: { errMsg?: string; returnAuthMsg?: string } };
  };
  try {
    json = JSON.parse(text);
  } catch {
    throw new KmaError(`기상청 ${res.status}: ${/<returnAuthMsg>(.*?)<\/returnAuthMsg>/.exec(text)?.[1] ?? text.slice(0, 200)}`);
  }
  const gate = json.OpenAPI_ServiceResponse?.cmmMsgHeader;
  if (gate || !res.ok) throw new KmaError(`기상청 ${res.status}: ${gate?.returnAuthMsg ?? gate?.errMsg ?? text.slice(0, 200)}`);
  const h = json.response?.header;
  if (h?.resultCode === '03') return []; // NO_DATA
  if (h?.resultCode && h.resultCode !== '00') throw new KmaError(`기상청 ${h.resultCode}: ${h.resultMsg}`);
  return json.response?.body?.items?.item ?? [];
}

const iso = (ymd: string) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;

/** 단기예보 항목들 → 날짜별 하루 날씨 (낮 09~21시 기준으로 하늘·비를 봄, 낮 값이 없는 날은 뺌) */
export function summarizeShort(items: Item[]): DailyWeather[] {
  const byDate = new Map<string, Item[]>();
  for (const it of items) {
    const d = String(it.fcstDate);
    byDate.set(d, [...(byDate.get(d) ?? []), it]);
  }
  const out: DailyWeather[] = [];
  for (const [ymd, list] of [...byDate.entries()].sort()) {
    const vals = (cat: string, day = false) =>
      list
        .filter((i) => i.category === cat && (!day || (Number(i.fcstTime) >= 900 && Number(i.fcstTime) <= 2100)))
        .map((i) => Number(i.fcstValue))
        .filter((n) => Number.isFinite(n));
    const tmp = vals('TMP');
    const tmn = vals('TMN')[0];
    const tmx = vals('TMX')[0];
    const pops = vals('POP', true);
    const pty = vals('PTY', true);
    const sky = vals('SKY', true);
    // 예보 끝날은 새벽 몇 시간치만 있어 낮 값이 없음 → 맑음으로 지어내지 않고 건너뜀(중기예보가 그날을 채움)
    if (!sky.length && !pty.length) continue;
    let condition: WeatherCondition = 'clear';
    const rainy = pty.filter((p) => p > 0);
    if (rainy.length) {
      const worst = Math.max(...rainy);
      condition = worst === 3 ? 'snow' : worst === 2 ? 'rain_snow' : worst === 4 ? 'shower' : 'rain';
    } else if (sky.length) {
      const avg = sky.reduce((a, b) => a + b, 0) / sky.length;
      condition = avg >= 3.5 ? 'cloudy' : avg >= 2 ? 'partly_cloudy' : 'clear';
    }
    out.push({
      date: iso(ymd),
      tempMin: Number.isFinite(tmn) ? tmn : tmp.length ? Math.min(...tmp) : null,
      tempMax: Number.isFinite(tmx) ? tmx : tmp.length ? Math.max(...tmp) : null,
      precipProb: pops.length ? Math.max(...pops) : null,
      condition,
      label: CONDITION_LABEL[condition],
      source: 'kma',
    });
  }
  return out;
}

/** 중기예보 하늘 문구("구름많고 비", "흐리고 눈") → 상태 */
export function midCondition(wf: string | undefined): WeatherCondition {
  const s = wf ?? '';
  if (/비\/눈|눈\/비|비 또는 눈/.test(s)) return 'rain_snow';
  if (/소나기/.test(s)) return 'shower';
  if (/눈/.test(s)) return 'snow';
  if (/비/.test(s)) return 'rain';
  if (/흐림|흐리고/.test(s)) return 'cloudy';
  if (/구름/.test(s)) return 'partly_cloudy';
  return 'clear';
}

function worse(a: WeatherCondition, b: WeatherCondition) {
  return CONDITION_RANK[a] >= CONDITION_RANK[b] ? a : b;
}

/** 중기예보 두 응답 → n일 뒤(tmFc 날짜 기준) 하루 날씨 */
export function summarizeMid(tmFc: string, land: Item | undefined, ta: Item | undefined): DailyWeather[] {
  const base = new Date(`${iso(tmFc.slice(0, 8))}T00:00:00Z`);
  const out: DailyWeather[] = [];
  for (let n = 3; n <= 10; n++) {
    const am = land?.[`wf${n}Am`] as string | undefined;
    const pm = land?.[`wf${n}Pm`] as string | undefined;
    const wf = (land?.[`wf${n}`] as string | undefined) ?? undefined;
    const rains = [land?.[`rnSt${n}Am`], land?.[`rnSt${n}Pm`], land?.[`rnSt${n}`]].map(Number).filter((x) => Number.isFinite(x));
    const min = Number(ta?.[`taMin${n}`]);
    const max = Number(ta?.[`taMax${n}`]);
    if (!am && !pm && !wf && !Number.isFinite(max)) continue;
    const condition = wf ? midCondition(wf) : worse(midCondition(am), midCondition(pm));
    const date = new Date(base.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    out.push({
      date,
      tempMin: Number.isFinite(min) ? min : null,
      tempMax: Number.isFinite(max) ? max : null,
      precipProb: rains.length ? Math.max(...rains) : null,
      condition,
      label: CONDITION_LABEL[condition],
      source: 'kma',
    });
  }
  return out;
}

/**
 * 국내 한 지점의 오늘~10일 뒤 날씨. 단기예보가 있는 날은 단기, 나머지는 중기(도시 지역 코드가 있을 때).
 */
export async function kmaForecast(
  loc: { lat: number; lng: number },
  mid?: { landRegId?: string; taRegId?: string },
  now = new Date(),
): Promise<DailyWeather[]> {
  const { nx, ny } = toKmaGrid(loc.lat, loc.lng);
  const { baseDate, baseTime } = latestShortBase(now);
  const short = summarizeShort(await get(SHORT, { numOfRows: 1200, base_date: baseDate, base_time: baseTime, nx, ny }));
  let midDays: DailyWeather[] = [];
  if (mid?.landRegId && mid.taRegId) {
    const tmFc = latestMidBase(now);
    const [land, ta] = await Promise.all([
      get(`${MID}/getMidLandFcst`, { numOfRows: 10, regId: mid.landRegId, tmFc }),
      get(`${MID}/getMidTa`, { numOfRows: 10, regId: mid.taRegId, tmFc }),
    ]);
    midDays = summarizeMid(tmFc, land[0], ta[0]);
  }
  // 오늘 날짜 이전은 빼고, 같은 날짜는 단기예보 우선
  const today = `${kstParts(now).ymd.slice(0, 4)}-${kstParts(now).ymd.slice(4, 6)}-${kstParts(now).ymd.slice(6, 8)}`;
  const byDate = new Map<string, DailyWeather>();
  for (const d of midDays) if (d.date >= today) byDate.set(d.date, d);
  for (const d of short) if (d.date >= today) byDate.set(d.date, d);
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
