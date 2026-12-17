import 'server-only';
import { serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchVideos, type FoundVideo } from './youtube';

/** 받은 지 이 날수가 지나면 다시 받음. 정책 상한 30일보다 여유를 둠(예약 작업이 며칠 빠져도 넘지 않게) */
export const REFRESH_AFTER_DAYS = 25;
/** 한 번에 다시 받을 최대 영상 수(videos.list 50개에 1단위 → 40단위) */
const MAX_PER_RUN = 2_000;
/** 한 번에 이 비율보다 많이 사라졌다고 나오면 API 쪽 문제로 보고 지우지 않음 */
const MAX_REMOVE_RATIO = 0.5;

export type RefreshResult = {
  checked: number;
  updated: number;
  removed: number;
  quotaUnits: number;
  /** 지울 영상이 너무 많아 지우지 않고 남겨 둔 수 */
  heldBack: number;
  more: boolean;
  stopReason?: string;
};

type Fetched = FoundVideo & { privacyStatus: string | null };

/**
 * 다시 받은 결과를 고칠 것·지울 것으로 나눕니다.
 * 목록에 없음(삭제·정지된 채널 등)이나 비공개는 지움. 일부 공개(unlisted)는 남김(사용자가 넣은 영상일 수 있음).
 */
export function splitRefresh(ids: string[], fetched: Fetched[]) {
  const byId = new Map(fetched.map((v) => [v.id, v]));
  const update: FoundVideo[] = [];
  const remove: string[] = [];
  for (const id of ids) {
    const v = byId.get(id);
    if (!v || v.privacyStatus === 'private') remove.push(id);
    else update.push(v);
  }
  const hold = ids.length >= 10 && remove.length > ids.length * MAX_REMOVE_RATIO;
  return { update, remove: hold ? [] : remove, heldBack: hold ? remove.length : 0 };
}

/**
 * 유튜브 API 값 30일 규칙(ENG-111, 정책 III.E.4). 받은 지 25일 넘은 영상의 제목·채널·썸네일을 다시 받고,
 * 더 볼 수 없는 영상은 지웁니다(video_places도 같이 지워짐). 사용자가 넣은 영상(api_fetched_at 없음)은 건너뜀.
 */
export async function refreshVideoApiData(now = new Date()): Promise<RefreshResult> {
  const result: RefreshResult = { checked: 0, updated: 0, removed: 0, quotaUnits: 0, heldBack: 0, more: false };
  const { youtubeApiKey, supabaseSecretKey } = serverEnv();
  if (!youtubeApiKey) return { ...result, stopReason: 'YOUTUBE_API_KEY가 없어 건너뜀' };
  if (!supabaseSecretKey) return { ...result, stopReason: 'SUPABASE_SECRET_KEY가 없어 건너뜀' };

  const db = createAdminClient();
  const cutoff = new Date(now.getTime() - REFRESH_AFTER_DAYS * 86400_000).toISOString();
  const { data, error } = await db
    .from('videos')
    .select('id')
    .not('api_fetched_at', 'is', null)
    .lt('api_fetched_at', cutoff)
    .order('api_fetched_at')
    .limit(MAX_PER_RUN + 1);
  if (error) throw new Error(`videos 읽기 실패: ${error.message}`);
  const ids = (data ?? []).map((r) => r.id as string);
  result.more = ids.length > MAX_PER_RUN;
  const todo = ids.slice(0, MAX_PER_RUN);
  if (!todo.length) return result;

  const fetched = await fetchVideos(todo, youtubeApiKey);
  result.checked = todo.length;
  result.quotaUnits = fetched.quotaUnits;
  const { update, remove, heldBack } = splitRefresh(todo, fetched.videos);
  result.heldBack = heldBack;

  const at = now.toISOString();
  // 한 줄씩 고침(upsert는 그사이 지워진 영상을 빈 줄로 다시 만들 수 있음). 10개씩 함께 보냄
  for (let i = 0; i < update.length; i += 10) {
    await Promise.all(
      update.slice(i, i + 10).map(async (v) => {
        const { error: upErr } = await db
          .from('videos')
          .update({ title: v.title, channel_id: v.channelId, channel_title: v.channelTitle, published_at: v.publishedAt, duration_seconds: v.durationSeconds, thumbnail_url: v.thumbnailUrl, api_fetched_at: at })
          .eq('id', v.id);
        if (upErr) throw new Error(`videos 고치기 실패: ${upErr.message}`);
        result.updated++;
      }),
    );
  }
  for (let i = 0; i < remove.length; i += 100) {
    const batch = remove.slice(i, i + 100);
    const { error: delErr } = await db.from('videos').delete().in('id', batch);
    if (delErr) throw new Error(`videos 지우기 실패: ${delErr.message}`);
    result.removed += batch.length;
  }
  if (heldBack) result.stopReason = `영상 ${todo.length}개 중 ${heldBack}개가 사라졌다고 나와 API 문제일 수 있어 지우지 않음`;
  return result;
}
