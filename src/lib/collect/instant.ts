import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import type { TripConditions } from '@/lib/agent/conditions';
import { runLinkStep } from '@/lib/places/link';
import { processOne, todaySearches } from './run';
import { searchTravelVideos, type FoundVideo } from './youtube';

/**
 * 즉석 유튜브 검색(WBS 4.6c, ENG-112). 수집 도시가 아닌 여행지로 일정을 짤 때, 일정 생성 전 한 차례(오케스트레이터의 youtube 단계)에서:
 * 1. 수집 도시이거나 이미 연결된 영상 장소가 넉넉하면 건너뜀(covered)
 * 2. 30일 안에 같은 여행지를 즉석 검색했으면 다시 검색하지 않고 그때 찾은 영상을 씀(reused)
 * 3. 아니면 검색어 3개(브이로그·맛집·가볼만한곳)를 동시에 검색(search.list 100단위씩, 하루 즉석 상한 80번)해
 *    영상 최대 QUEUE_MAX개를 대기(pending)로 저장
 * 4. 대기 영상 중 READ_NOW개만 지금 Gemini로 읽음(영상 1개 입력 약 8만 토큰, 무료 등급 분당 25만이라 동시 2개).
 *    못 읽은 영상은 대기로 남아 매일 수집(claim_next_video)이 이어서 읽고, 장소 연결(2.6)이 붙여 다음 사람부터는 유튜브 DB 후보가 됨
 * 5. 방금 읽은 영상 속 장소를 바로 장소 연결(2.6, link.ts)로 카카오·구글 장소와 연결. 연결된 곳은 일정 차례의 유튜브 DB 후보(candidates.ts)로 들어감
 *    (지어낸 장소 0 규칙 그대로, 구글은 장소 연결의 하루 무료 한도 안에서)
 */

/** 하루 즉석 검색 상한(기본 한도 search.list 100번 - 수집 20번). 할당량 상향(4.7) 통과 뒤 올림 */
export const INSTANT_SEARCHES_PER_DAY = 80;
/** 같은 여행지를 다시 검색하지 않는 기간(일) */
export const REUSE_DAYS = 30;
/** 이번 일정에서 지금 읽을 영상 수 */
export const READ_NOW = 2;
/** 한 여행지에 대기로 저장할 영상 수(매일 수집이 이어서 읽음) */
export const QUEUE_MAX = 8;
/** 연결된 영상 장소가 이만큼 있으면 이미 데이터가 있는 여행지로 봄 */
export const COVERED_PLACES = 10;
/** 읽어 둔 영상이 이만큼 있으면 더 읽지 않음 */
export const MATCH_VIDEOS = 3;
/** Gemini 한 영상 제한 시간. 운영 기록 p90 28초(2026-12-17) */
const READ_TIMEOUT_MS = 45_000;
/** 장소 연결을 멈추고 응답할 여유 */
const LINK_RESERVE_MS = 10_000;

export const instantQueries = (city: string) => [`${city} 여행 브이로그`, `${city} 맛집`, `${city} 가볼만한곳`];

export type InstantResult = {
  /** off 키 없음 · covered 이미 데이터 있음 · reused 30일 안 검색 결과 씀 · searched 새로 검색 · cap 오늘 상한 */
  status: 'off' | 'covered' | 'reused' | 'searched' | 'cap';
  /** 영상 속 장소를 뽑아 둔 영상(최근 것 최대 MATCH_VIDEOS개, 확인·기록용) */
  videoIds: string[];
  searches: number;
  queued: number;
  read: number;
  /** 지금 읽다 실패한 수(대기로 돌아가 매일 수집이 다시 읽음) */
  readFailed: number;
  /** 이번에 실제 장소와 연결한 수(같은 이름 재사용 포함) */
  linked: number;
  /** 이번에 연결을 시도한 영상 속 장소 수(0이면 이미 다 연결돼 있었음) */
  linkTried: number;
};

/** 검색어별 결과를 번갈아 골라(브이로그 1·맛집 1·가볼 곳 1·…) 이미 있는 영상은 빼고 최대 max개 */
export function interleave(lists: FoundVideo[][], skip: Set<string>, max: number): FoundVideo[] {
  const out: FoundVideo[] = [];
  const seen = new Set(skip);
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const v = l[i];
      if (!v || seen.has(v.id)) continue;
      seen.add(v.id);
      out.push(v);
      if (out.length >= max) break;
    }
  }
  return out;
}

/** 지금 읽을지: 이미 읽어 둔 영상이 MATCH_VIDEOS보다 적고, 남은 시간이 넉넉할 때만 */
export function readCount(doneCount: number, pendingCount: number, remainingMs: number): number {
  if (remainingMs < READ_TIMEOUT_MS + 15_000) return 0;
  return Math.max(0, Math.min(READ_NOW, MATCH_VIDEOS - doneCount, pendingCount));
}

export async function instantVideos(c: TripConditions, who: { userId: string | null }, opts: { remainingMs: number }): Promise<InstantResult> {
  const started = Date.now();
  const result: InstantResult = { status: 'off', videoIds: [], searches: 0, queued: 0, read: 0, readFailed: 0, linked: 0, linkTried: 0 };
  const env = serverEnv();
  const city = c.destination?.city?.trim();
  if (!city || !env.youtubeApiKey || !env.geminiApiKey || !isSupabaseConfigured() || !env.supabaseSecretKey) return result;
  const db = createAdminClient();

  if (await covered(db, city)) return { ...result, status: 'covered' };

  const since = new Date(Date.now() - REUSE_DAYS * 86400_000).toISOString();
  const { data: recent } = await db
    .from('youtube_searches')
    .select('id')
    .eq('source', 'instant')
    .eq('city', city)
    .is('error', null)
    .gte('created_at', since)
    .limit(1);
  if (recent?.length) {
    result.status = 'reused';
  } else {
    const left = INSTANT_SEARCHES_PER_DAY - (await todaySearches(db, 'instant'));
    if (left <= 0) {
      result.status = 'cap';
    } else {
      result.status = 'searched';
      await search(db, city, c.destination?.isDomestic ?? true, instantQueries(city).slice(0, left), env.youtubeApiKey, result);
    }
  }

  // 이 여행지 영상: 읽어 둔 것 + 대기 중인 것(먼저 찾은 순서)
  const { data: vids } = await db.from('videos').select('id, status').eq('city', city).in('status', ['done', 'pending']).order('created_at').limit(QUEUE_MAX * 3);
  const done = (vids ?? []).filter((v) => v.status === 'done').map((v) => v.id as string);
  const pending = (vids ?? []).filter((v) => v.status === 'pending').map((v) => v.id as string);
  const n = readCount(done.length, pending.length, opts.remainingMs);
  if (n) {
    // 매일 수집과 겹치지 않게 먼저 잡아 둠(claim_next_video와 같은 방식). 30분 지나도 안 끝나면 수집이 다시 잡음
    const { data: claimed } = await db
      .from('videos')
      .update({ status: 'processing', claimed_at: new Date().toISOString(), error: null })
      .in('id', pending.slice(0, n))
      .eq('status', 'pending')
      .select('id, attempts');
    const ids = (claimed ?? []).map((v) => v.id as string);
    if (ids.length) {
      // 시도 횟수(claim_next_video처럼 +1). 한도·혼잡으로 실패하면 processOne이 되돌림
      await Promise.all((claimed ?? []).map((v) => db.from('videos').update({ attempts: (v.attempts as number) + 1 }).eq('id', v.id)));
      const reads = await Promise.all(ids.map((id) => processOne(db, { id }, env.geminiApiKey, env.geminiModel, { timeoutMs: READ_TIMEOUT_MS, purpose: 'youtube_instant', userId: who.userId })));
      reads.forEach((r, i) => {
        if (r.ok) {
          result.read++;
          done.push(ids[i]);
        } else result.readFailed++;
      });
    }
  }
  // 읽어 둔 영상 속 장소를 바로 실제 장소와 연결(매일 장소 연결과 같은 규칙·무료 한도). 연결된 곳은 이번 일정의 유튜브 DB 후보가 됨.
  // 이미 연결한 곳은 건너뛰고, 시간이 모자라 못 한 곳은 매일 장소 연결(13~16시)이 이어 감
  const linkMs = opts.remainingMs - (Date.now() - started) - LINK_RESERVE_MS;
  if (done.length && linkMs > 5_000) {
    const l = await runLinkStep({ videoIds: done, budgetMs: linkMs, skipHours: true }).catch((e) => {
      console.warn('[instant] 장소 연결 실패', String(e));
      return null;
    });
    if (l) {
      result.linked = l.matched + l.reused;
      result.linkTried = l.matched + l.reused + l.unmatched + l.skipped + l.errors;
    }
  }
  // 최근에 읽은 것부터(방금 읽은 영상 포함)
  result.videoIds = done.slice(-MATCH_VIDEOS).reverse();
  return result;
}

/** 수집 도시(active)이거나 연결된 영상 장소가 넉넉하면 즉석 검색이 필요 없음 */
async function covered(db: SupabaseClient, city: string) {
  const { data: row } = await db.from('collect_cities').select('active').eq('city', city).maybeSingle();
  if (row?.active) return true;
  const { count } = await db
    .from('video_places')
    .select('id, places!inner(city)', { count: 'exact', head: true })
    .eq('match_status', 'matched')
    .eq('places.city', city);
  return (count ?? 0) >= COVERED_PLACES;
}

async function search(db: SupabaseClient, city: string, domestic: boolean, queries: string[], key: string, result: InstantResult) {
  // 영상·검색 기록의 외래 키. 수집 목록에는 안 나오게 active=false
  await db.from('collect_cities').upsert({ city, is_domestic: domestic, active: false, target_count: QUEUE_MAX, priority: 1000 }, { onConflict: 'city', ignoreDuplicates: true });
  const found = await Promise.all(
    queries.map(async (query) => {
      result.searches++;
      try {
        const r = await searchTravelVideos(query, null, key);
        const { data: log } = await db
          .from('youtube_searches')
          .insert({ city, query, source: 'instant', next_page_token: r.nextPageToken, result_count: r.resultCount, new_video_count: 0, quota_units: r.quotaUnits })
          .select('id')
          .single();
        return { searchId: (log?.id as number | undefined) ?? null, videos: r.videos };
      } catch (e) {
        console.warn('[instant] 유튜브 검색 실패', query, String(e));
        await db.from('youtube_searches').insert({ city, query, source: 'instant', error: String(e).slice(0, 1000), quota_units: 100 });
        return { searchId: null, videos: [] as FoundVideo[] };
      }
    }),
  );
  const all = found.flatMap((f) => f.videos.map((v) => v.id));
  const { data: existing } = await db.from('videos').select('id').in('id', all.length ? all : ['-']);
  const picked = interleave(
    found.map((f) => f.videos),
    new Set((existing ?? []).map((v) => v.id as string)),
    QUEUE_MAX,
  );
  if (!picked.length) return;
  const searchOf = new Map(found.flatMap((f) => f.videos.map((v) => [v.id, f.searchId] as const)));
  const { error } = await db.from('videos').insert(
    picked.map((v) => ({
      id: v.id,
      city,
      search_id: searchOf.get(v.id) ?? null,
      title: v.title,
      channel_id: v.channelId,
      channel_title: v.channelTitle,
      published_at: v.publishedAt,
      duration_seconds: v.durationSeconds,
      thumbnail_url: v.thumbnailUrl,
      api_fetched_at: new Date().toISOString(),
    })),
  );
  if (error) {
    console.warn('[instant] 영상 저장 실패', error.message);
    return;
  }
  result.queued = picked.length;
  for (const f of found) {
    const n = picked.filter((v) => searchOf.get(v.id) === f.searchId).length;
    if (f.searchId && n) await db.from('youtube_searches').update({ new_video_count: n }).eq('id', f.searchId);
  }
}
