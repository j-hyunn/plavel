import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { aiCallRow } from '@/lib/billing/ai-cost';
import { serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { extractPlacesFromYoutube, GeminiError, timestampToSeconds } from './gemini';
import { searchTravelVideos } from './youtube';

/**
 * 한 번 호출(한 단계)에서 새 영상을 시작할 수 있는 시간. 마지막 영상이 Gemini 제한 시간(130초)을 다 써도
 * 함수 최대 300초 안에 끝나도록 140 + 130 + 여유로 잡습니다.
 */
const STEP_BUDGET_MS = 140_000;
const GEMINI_TIMEOUT_MS = 130_000;
/** Gemini 서버 혼잡(503 등)이 났을 때 쉬는 시간과, 연달아 몇 번이면 이번 실행을 접을지 */
const BUSY_WAIT_MS = 30_000;
const MAX_BUSY_IN_A_ROW = 3;
/** 하루 검색 상한(할당량 하루 10,000 중 search 1회 = 100) */
const MAX_SEARCHES_PER_DAY = 20;
const MAX_ATTEMPTS = 3;

export type StepResult = {
  processed: number;
  failed: number;
  searched: number;
  newVideos: number;
  todayCount: number;
  todaySeconds: number;
  /** 다음 단계를 이어서 불러야 하는지 */
  more: boolean;
  stopReason?: string;
  /** Gemini 서버 혼잡으로 멈춤: 다음 예약 시간에 다시 하면 됨 */
  retryLater?: boolean;
};

/** 한국 시간 오늘 0시(UTC ISO) */
export function kstMidnightIso(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600_000);
  kst.setUTCHours(0, 0, 0, 0);
  return new Date(kst.getTime() - 9 * 3600_000).toISOString();
}

async function todayUsage(db: SupabaseClient) {
  const since = kstMidnightIso();
  const { data, error } = await db.from('videos').select('duration_seconds').gte('claimed_at', since);
  if (error) throw error;
  return {
    count: data.length,
    seconds: data.reduce((s, v) => s + (v.duration_seconds ?? 0), 0),
  };
}

/** 오늘 한 검색 수. 수집(collect)과 즉석 검색(instant, instant.ts)은 상한을 따로 셈 */
export async function todaySearches(db: SupabaseClient, source: 'collect' | 'instant' = 'collect') {
  const { count, error } = await db
    .from('youtube_searches')
    .select('id', { count: 'exact', head: true })
    .eq('source', source)
    .gte('created_at', kstMidnightIso());
  if (error) throw error;
  return count ?? 0;
}

/** 대기 영상이 오늘 처리할 만큼 없으면, 목표에 가장 못 미친 도시부터 유튜브에서 더 찾아 둡니다. */
async function discover(db: SupabaseClient, need: number, youtubeKey: string) {
  let searched = 0;
  let added = 0;
  const { data: cities, error } = await db.rpc('collect_city_status');
  if (error) throw error;
  const order = (cities as Array<{ city: string; search_query: string | null; target_count: number; done: number; queued: number }>)
    .filter((c) => c.done + c.queued < c.target_count)
    .sort((a, b) => (a.done + a.queued) / a.target_count - (b.done + b.queued) / b.target_count);

  let searchesLeft = MAX_SEARCHES_PER_DAY - (await todaySearches(db));
  for (const c of order) {
    if (added >= need || searchesLeft <= 0) break;
    const query = c.search_query || `${c.city} 여행 브이로그`;
    // 같은 검색어로 지난번에 멈춘 다음 페이지부터 이어서 찾습니다.
    const { data: last } = await db
      .from('youtube_searches')
      .select('next_page_token, error')
      .eq('city', c.city)
      .eq('query', query)
      .is('error', null)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (last && !last.next_page_token) continue; // 이 검색어는 끝까지 봤음

    searchesLeft--;
    searched++;
    try {
      const r = await searchTravelVideos(query, last?.next_page_token ?? null, youtubeKey);
      const room = c.target_count - c.done - c.queued;
      const { data: existing } = await db.from('videos').select('id').in('id', r.videos.length ? r.videos.map((v) => v.id) : ['-']);
      const seen = new Set((existing ?? []).map((v) => v.id));
      const fresh = r.videos.filter((v) => !seen.has(v.id)).slice(0, room);
      const { data: log, error: logErr } = await db
        .from('youtube_searches')
        .insert({
          city: c.city,
          query,
          page_token: last?.next_page_token ?? null,
          next_page_token: r.nextPageToken,
          result_count: r.resultCount,
          new_video_count: fresh.length,
          quota_units: r.quotaUnits,
        })
        .select('id')
        .single();
      if (logErr) throw logErr;
      if (fresh.length) {
        const { error: insErr } = await db.from('videos').insert(
          fresh.map((v) => ({
            id: v.id,
            city: c.city,
            search_id: log.id,
            title: v.title,
            channel_id: v.channelId,
            channel_title: v.channelTitle,
            published_at: v.publishedAt,
            duration_seconds: v.durationSeconds,
            thumbnail_url: v.thumbnailUrl,
            api_fetched_at: new Date().toISOString(),
          })),
        );
        if (insErr) throw insErr;
        added += fresh.length;
      }
    } catch (e) {
      await db.from('youtube_searches').insert({ city: c.city, query, page_token: last?.next_page_token ?? null, error: String(e).slice(0, 1000), quota_units: 100 });
      // 할당량 초과 등: 오늘 검색은 그만
      break;
    }
  }
  return { searched, added };
}

/**
 * 영상 하나를 Gemini로 읽어 video_places를 만들고 done으로. 실패하면 대기로 되돌리거나(한도·혼잡) 시도 횟수를 셈.
 * 매일 수집과 즉석 검색(instant.ts)이 같이 씀. 부르기 전에 영상을 processing으로 잡아 둬야 함(claim_next_video 또는 즉석 검색).
 */
export async function processOne(
  db: SupabaseClient,
  video: { id: string },
  apiKey: string,
  model: string,
  opts: { timeoutMs?: number; purpose?: 'youtube_extract' | 'youtube_instant'; userId?: string | null } = {},
) {
  const started = Date.now();
  const log = { provider: 'gemini' as const, model, purpose: opts.purpose ?? ('youtube_extract' as const), userId: opts.userId ?? null, videoId: video.id };
  try {
    const r = await extractPlacesFromYoutube(video.id, { apiKey, model, timeoutMs: opts.timeoutMs ?? GEMINI_TIMEOUT_MS });
    await db.from('ai_calls').insert(aiCallRow({ ...log, inputTokens: r.inputTokens, outputTokens: r.outputTokens, durationMs: Date.now() - started }));
    const rows = r.data.places.map((p, i) => ({
      video_id: video.id,
      place_order: Number.isInteger(p.order) ? p.order : i + 1,
      day: p.day ?? null,
      name_ko: p.name_ko,
      name_local: p.name_local ?? null,
      category: p.category ?? null,
      timestamp_text: p.timestamp ?? null,
      timestamp_seconds: timestampToSeconds(p.timestamp),
      note: p.note?.trim() || null,
      tip: p.tip?.trim() || null,
      confidence: p.confidence ?? null,
    }));
    // 순서 번호가 겹치면 뒤의 것을 버리지 않도록 다시 번호를 매깁니다.
    const orders = new Set<number>();
    rows.forEach((row, i) => {
      if (orders.has(row.place_order)) row.place_order = 1000 + i;
      orders.add(row.place_order);
    });
    await db.from('video_places').delete().eq('video_id', video.id);
    if (rows.length) {
      const { error } = await db.from('video_places').insert(rows);
      if (error) throw error;
    }
    await db
      .from('videos')
      .update({
        status: 'done',
        extracted: r.data,
        model,
        input_tokens: r.inputTokens,
        output_tokens: r.outputTokens,
        processed_at: new Date().toISOString(),
        error: null,
      })
      .eq('id', video.id);
    return { ok: true as const, extraction: r.data };
  } catch (e) {
    const kind = e instanceof GeminiError ? e.kind : 'other';
    const message = String(e instanceof Error ? e.message : e).slice(0, 1000);
    await db.from('ai_calls').insert(aiCallRow({ ...log, durationMs: Date.now() - started, ok: false, error: message }));
    if (kind === 'rate' || kind === 'busy') {
      // 한도 초과·서버 혼잡은 영상 탓이 아닙니다. 대기로 되돌리고, 오늘 쓴 개수(claimed_at)와 시도 횟수에서도 뺍니다.
      const { data: v } = await db.from('videos').select('attempts').eq('id', video.id).single();
      await db
        .from('videos')
        .update({ status: 'pending', claimed_at: null, attempts: Math.max(0, (v?.attempts ?? 1) - 1), error: message })
        .eq('id', video.id);
    } else {
      const { data: v } = await db.from('videos').select('attempts').eq('id', video.id).single();
      const giveUp = kind === 'video' || (v?.attempts ?? MAX_ATTEMPTS) >= MAX_ATTEMPTS;
      await db
        .from('videos')
        .update({ status: giveUp ? (kind === 'video' ? 'skipped' : 'failed') : 'pending', error: message })
        .eq('id', video.id);
    }
    const retryAfterMs = e instanceof GeminiError ? e.retryAfterMs : undefined;
    return { ok: false as const, kind, message, retryAfterMs };
  }
}

/** 매일 수집의 한 단계. 시간 안에서 영상을 하나씩 처리하고, 남았으면 more=true. */
export async function runCollectStep(): Promise<StepResult> {
  const env = serverEnv();
  const result: StepResult = { processed: 0, failed: 0, searched: 0, newVideos: 0, todayCount: 0, todaySeconds: 0, more: false };
  if (!env.youtubeApiKey || !env.geminiApiKey) {
    return { ...result, stopReason: 'YOUTUBE_API_KEY 또는 GEMINI_API_KEY가 없어 건너뜀' };
  }
  const db = createAdminClient();
  const started = Date.now();
  let busyInARow = 0;

  let usage = await todayUsage(db);
  const remaining = env.collectDailyLimit - usage.count;
  if (remaining > 0) {
    const { count: pending } = await db.from('videos').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    if ((pending ?? 0) < remaining) {
      const d = await discover(db, remaining - (pending ?? 0), env.youtubeApiKey);
      result.searched = d.searched;
      result.newVideos = d.added;
    }
  }

  while (Date.now() - started < STEP_BUDGET_MS) {
    if (usage.count >= env.collectDailyLimit) {
      result.stopReason = `오늘 목표 ${env.collectDailyLimit}개 도달`;
      break;
    }
    if (usage.seconds >= env.collectDailyVideoSeconds) {
      result.stopReason = '오늘 영상 길이 상한 도달';
      break;
    }
    const { data: claimed, error } = await db.rpc('claim_next_video', { max_attempts: MAX_ATTEMPTS });
    if (error) throw error;
    const video = (claimed as Array<{ id: string; duration_seconds: number | null }> | null)?.[0];
    if (!video) {
      result.stopReason = '처리할 영상 없음';
      break;
    }
    const r = await processOne(db, video, env.geminiApiKey, env.geminiModel);
    if (r.ok || r.kind !== 'busy') busyInARow = 0;
    if (r.ok) result.processed++;
    else {
      result.failed++;
      if (r.kind === 'busy') {
        // Gemini 서버 혼잡(503 "high demand" 등): 영상은 대기로 돌려놨습니다. 잠깐 쉬고, 계속되면 이번 실행은 접고 다음 예약 시간에 다시 합니다.
        busyInARow++;
        if (busyInARow >= MAX_BUSY_IN_A_ROW) {
          result.stopReason = `Gemini 서버 혼잡(${r.message.slice(0, 40)})이 ${busyInARow}번 연달아 나서 멈춤`;
          result.retryLater = true;
          break;
        }
        if (Date.now() - started + BUSY_WAIT_MS > STEP_BUDGET_MS) break;
        await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS));
        continue;
      }
      if (r.kind === 'rate') {
        if (r.retryAfterMs) {
          // 분당 한도: 잠깐 쉬었다 이어 갑니다. 이번 단계 시간이 모자라면 다음 단계에서 이어 갑니다(more=true).
          result.failed--;
          if (Date.now() - started + r.retryAfterMs > STEP_BUDGET_MS) break;
          await new Promise((resolve) => setTimeout(resolve, r.retryAfterMs));
          continue;
        }
        result.stopReason = 'Gemini 하루 한도 초과(429)';
        break;
      }
    }
    usage = await todayUsage(db);
  }

  result.todayCount = usage.count;
  result.todaySeconds = usage.seconds;
  // 시간이 다 돼서 멈춘 경우에만 다음 단계로 이어 갑니다.
  result.more = !result.stopReason;
  return result;
}
