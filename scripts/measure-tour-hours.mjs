// WBS 1.7: TourAPI 영업시간 채움 비율 측정. 실행: node scripts/measure-tour-hours.mjs
// .env.local 의 TOUR_API_KEY 사용. 결과는 화면과 tour-hours-result.json 에 남깁니다.
import { readFileSync, writeFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const KEY = env.TOUR_API_KEY;
if (!KEY) { console.error('TOUR_API_KEY 없음'); process.exit(1); }
const BASE = 'https://apis.data.go.kr/B551011/KorService2';
const AREAS = { 서울: 1, 부산: 6, 제주: 39, 강원: 32, 경북: 35, 전남: 38 };
const TYPES = {
  음식점: { id: 39, time: 'opentimefood', rest: 'restdatefood' },
  관광지: { id: 12, time: 'usetime', rest: 'restdate' },
  문화시설: { id: 14, time: 'usetimeculture', rest: 'restdateculture' },
  쇼핑: { id: 38, time: 'opentime', rest: 'restdateshopping' },
};
const PER = 15;
async function call(op, params) {
  const u = new URL(`${BASE}/${op}`);
  for (const [k, v] of Object.entries({ serviceKey: KEY, MobileOS: 'ETC', MobileApp: 'Plavel', _type: 'json', ...params })) u.searchParams.set(k, String(v));
  const r = await fetch(u);
  const t = await r.text();
  try { return JSON.parse(t).response.body; } catch { throw new Error(`${op} ${r.status}: ${t.slice(0, 200)}`); }
}
const clean = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
const hasClock = (s) => /\d{1,2}\s*[:시]\s*\d{0,2}/.test(s);
const out = {};
for (const [tname, t] of Object.entries(TYPES)) {
  const agg = { n: 0, filled: 0, clock: 0, rest: 0, samples: [] };
  for (const [aname, area] of Object.entries(AREAS)) {
    const list = await call('areaBasedList2', { contentTypeId: t.id, areaCode: area, numOfRows: PER, pageNo: 1 + Math.floor(Math.random() * 5), arrange: 'Q' });
    const items = [].concat(list?.items?.item ?? []);
    for (const it of items) {
      const d = await call('detailIntro2', { contentId: it.contentid, contentTypeId: t.id });
      const x = [].concat(d?.items?.item ?? [])[0] ?? {};
      const time = clean(x[t.time]); const rest = clean(x[t.rest]);
      agg.n++; if (time) agg.filled++; if (hasClock(time)) agg.clock++; if (rest) agg.rest++;
      if (agg.samples.length < 6 && time) agg.samples.push(`${aname} ${it.title}: ${time.slice(0, 80)}`);
    }
    process.stdout.write('.');
  }
  out[tname] = agg;
}
console.log('\n유형 | 표본 | 영업시간 있음 | 시각 들어있음 | 휴무일 있음');
for (const [k, a] of Object.entries(out)) {
  const p = (v) => `${v}(${Math.round((v / Math.max(1, a.n)) * 100)}%)`;
  console.log(`${k} | ${a.n} | ${p(a.filled)} | ${p(a.clock)} | ${p(a.rest)}`);
}
for (const [k, a] of Object.entries(out)) { console.log(`\n[${k} 예]`); a.samples.forEach((s) => console.log(' - ' + s)); }
writeFileSync('tour-hours-result.json', JSON.stringify({ at: new Date().toISOString(), areas: AREAS, perAreaPerType: PER, out }, null, 2));
