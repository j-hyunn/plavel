import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { cityInfo } from '@/lib/places/cities';
import { findDomesticByGoogle, findDomesticPlace, findOverseasPlace, prepareInput, type Searchers } from '@/lib/places/find';
import { fromGoogle, searchGooglePlaces } from '@/lib/places/google';
import { fromKakao, searchKakaoPlaces } from '@/lib/places/kakao';
import { routeBetween } from '@/lib/places/route';
import type { PlaceCategory } from '@/lib/places/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * 개발 확인용(미리보기·로컬에서만, 운영에선 404). 실제 키로 장소 검색·경로·영상 장소 연결을 시험하고 결과만 보여 줍니다.
 * DB에는 쓰지 않습니다(읽기만). 미리보기 주소는 Vercel 로그인으로 막혀 있습니다.
 *   /api/dev/places-check            경로 시험(국내·해외)
 *   /api/dev/places-check?sample=30  수집한 영상 장소 30개를 연결해 보기(저장 안 함)
 *   /api/dev/places-check?status=unmatched  그 상태(unmatched·pending)의 장소를 지금 규칙으로 다시 찾아 보기(저장 안 함)
 *   /api/dev/places-check?q=제주 88버거  카카오 검색 결과 그대로 보기
 */
export async function GET(request: NextRequest) {
  if (process.env.VERCEL_ENV === 'production' || (!process.env.VERCEL_ENV && process.env.NODE_ENV === 'production')) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const sample = Number(request.nextUrl.searchParams.get('sample') ?? '0');
  const status = request.nextUrl.searchParams.get('status');
  const unmatched = Boolean(status);
  const rawQ = request.nextUrl.searchParams.get('q');
  if (rawQ) {
    // 여러 개는 | 로 나눔
    const res: Record<string, unknown> = {};
    for (const one of rawQ.split('|').map((x) => x.trim()).filter(Boolean).slice(0, 40)) {
      const r = await searchKakaoPlaces(one, { size: 5 });
      res[one] = r.documents.map((d) => `${d.place_name} / ${(d.road_address_name || d.address_name).split(' ').slice(0, 3).join(' ')}`);
    }
    return NextResponse.json(res);
  }
  const city = request.nextUrl.searchParams.get('city');
  const out: Record<string, unknown> = {};
  const safe = async (name: string, fn: () => Promise<unknown>) => {
    try {
      out[name] = await fn();
    } catch (e) {
      out[name] = { error: String(e instanceof Error ? e.message : e) };
    }
  };

  const searchers: Searchers = {
    kakao: async (q, o) => (await searchKakaoPlaces(q, { categoryGroupCode: o.categoryGroupCode })).documents.map((d) => fromKakao(d)),
    google: async (q, o) => (await searchGooglePlaces(q, { near: o.near, radiusM: o.radiusM, fields: 'basic' })).map((p) => fromGoogle(p)),
  };

  if (!sample && !unmatched) {
    // 국내: 제주 동문시장 → 제주국제공항(대중교통), 동문시장 → 관덕정(1km 미만, 계산)
    await safe('kakaoSearch', async () => (await searchKakaoPlaces('제주 동문시장', { size: 3 })).documents.map((d) => fromKakao(d)));
    await safe('kakaoTransit', () =>
      routeBetween({ location: { lat: 33.5118, lng: 126.5277 }, name: '동문시장' }, { location: { lat: 33.5066, lng: 126.4929 }, name: '제주국제공항' }, { domestic: true }),
    );
    await safe('kakaoShortWalk', () =>
      routeBetween({ location: { lat: 33.5118, lng: 126.5277 } }, { location: { lat: 33.5133, lng: 126.5222 } }, { domestic: true }),
    );
    await safe('kakaoWalk2km', () =>
      routeBetween({ location: { lat: 33.5118, lng: 126.5277 } }, { location: { lat: 33.4996, lng: 126.5312 } }, { domestic: true }),
    );
    // 해외: 시부야역 → 센소지(대중교통)
    await safe('googleSearch', async () => (await searchGooglePlaces('浅草寺 Tokyo', { pageSize: 3, near: { lat: 35.68, lng: 139.77 } })).map((p) => fromGoogle(p)));
    await safe('googleTransit', () =>
      routeBetween({ location: { lat: 35.658, lng: 139.7016 } }, { location: { lat: 35.7148, lng: 139.7967 } }, { domestic: false, country: 'JP' }),
    );
    // 도시별 구글 대중교통 지원 확인(일본은 API로 대중교통이 안 나올 수 있음)
    const pairs: Record<string, [number, number, number, number]> = {
      taipei: [25.0339, 121.5645, 25.0372, 121.4999],
      paris: [48.8606, 2.3376, 48.8584, 2.2945],
      bangkok: [13.7465, 100.5348, 13.7516, 100.4927],
      hongkong: [22.2783, 114.1747, 22.2988, 114.1722],
      singapore: [1.2834, 103.8607, 1.3048, 103.8318],
      osaka: [34.7025, 135.4959, 34.6687, 135.5013],
      fukuoka: [33.5902, 130.4207, 33.5933, 130.3515],
      sapporo: [43.0687, 141.3508, 43.0539, 141.3093],
      okinawa: [26.206, 127.6466, 26.217, 127.7195],
      danang: [16.0439, 108.1994, 16.06, 108.247],
      nhatrang: [12.221, 109.2, 12.2655, 109.1953],
      cebu: [10.2817, 123.8807, 10.3181, 123.905],
      guam: [13.5135, 144.8065, 13.4757, 144.7504],
    };
    for (const [k, [a, b, c, d]] of Object.entries(pairs)) {
      await safe(`googleTransit_${k}`, async () => {
        const leg = await routeBetween({ location: { lat: a, lng: b } }, { location: { lat: c, lng: d } }, { domestic: false });
        return { mode: leg.mode, source: leg.source, min: Math.round(leg.durationSec / 60), fare: leg.fare, steps: leg.steps.map((s) => `${s.mode}${s.line ? ` ${s.line}` : ''}`), why: leg.fallbackReason };
      });
    }
    return NextResponse.json(out);
  }

  const db = createAdminClient();
  let q = db
    .from('video_places')
    .select('id, name_ko, name_local, category, videos!inner(city)')
    .order('id')
    .limit(unmatched ? 200 : Math.min(100, sample));
  if (city) q = q.eq('videos.city', city);
  if (status) q = q.eq('match_status', status);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = (data ?? []) as unknown as Array<{ id: number; name_ko: string; name_local: string | null; category: PlaceCategory | null; videos: { city: string } }>;
  const results = [];
  let ok = 0;
  let skipped = 0;
  for (const r of rows) {
    const info = cityInfo(r.videos.city);
    const prepared = prepareInput({ nameKo: r.name_ko, nameLocal: r.name_local, category: r.category }, info);
    if ('skip' in prepared) {
      skipped++;
      results.push({ name: r.name_ko, skipped: prepared.skip });
      continue;
    }
    const input = prepared.input;
    try {
      let f = info?.isDomestic === false ? await findOverseasPlace(input, info, searchers) : await findDomesticPlace(input, info, searchers);
      let via = info?.isDomestic === false ? 'google' : 'kakao';
      if (!f.ok && info?.isDomestic !== false) {
        const g = await findDomesticByGoogle(input, info, searchers);
        if (g.ok) {
          f = g;
          via = 'google';
        } else if (!f.ok) {
          f = { ...f, elsewhere: f.elsewhere ?? g.elsewhere };
        }
      }
      if (!f.ok && f.elsewhere) {
        skipped++;
        results.push({ name: r.name_ko, skipped: `다른 지역 장소(${f.elsewhere})` });
        continue;
      }
      if (f.ok) ok++;
      results.push(
        f.ok
          ? { name: r.name_ko, ok: true, via, found: f.place.name, address: f.place.address, category: f.place.category, score: f.score }
          : { name: r.name_ko, ok: false, reason: f.reason, best: f.bestName, bestScore: f.bestScore },
      );
    } catch (e) {
      results.push({ name: r.name_ko, error: String(e) });
    }
  }
  return NextResponse.json({ total: rows.length, matched: ok, skipped, results });
}
