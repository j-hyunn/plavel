import 'server-only';
import { publicEnv, serverEnv } from '@/lib/env';
import { sendDiscord, type DiscordEmbed } from '@/lib/notify/discord';
import { createAdminClient } from '@/lib/supabase/admin';
import { kstMidnightIso } from './run';

export type CollectOutcome =
  /** 정상 종료(한도 도달, 처리할 영상 없음 등) */
  | { kind: 'finished'; stopReason?: string; steps: number }
  /** 키가 없어 건너뜀 */
  | { kind: 'skipped'; stopReason: string; steps: number }
  /** 단계 수 상한에 걸리거나 다음 단계 호출이 실패해 중간에 멈춤 */
  | { kind: 'interrupted'; reason: string; steps: number }
  /** 오류로 실패 */
  | { kind: 'error'; error: string; steps: number };

type DoneVideo = { id: string; title: string; city: string | null; places: string[] };

type TodayStats = {
  videos: DoneVideo[];
  videosDone: number;
  places: number;
  failures: number;
  searches: number;
  newVideos: number;
  pending: number;
};

/** 한국 시간 오늘 하루 동안의 수집 결과를 DB에서 셉니다(여러 단계를 합친 값). */
async function todayStats(): Promise<TodayStats> {
  const db = createAdminClient();
  const since = kstMidnightIso();
  const [done, fails, searches, pending] = await Promise.all([
    db.from('videos').select('id, title, city').eq('status', 'done').gte('processed_at', since).order('processed_at'),
    db
      .from('ai_calls')
      .select('id', { count: 'exact', head: true })
      .eq('purpose', 'youtube_extract')
      .eq('ok', false)
      .gte('created_at', since),
    db.from('youtube_searches').select('new_video_count').gte('created_at', since),
    db.from('videos').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);
  if (done.error) throw done.error;
  if (fails.error) throw fails.error;
  if (searches.error) throw searches.error;
  if (pending.error) throw pending.error;

  const ids = done.data.map((v) => v.id);
  const byVideo = new Map<string, string[]>(ids.map((id) => [id, []]));
  let places = 0;
  if (ids.length) {
    const { data, count, error } = await db
      .from('video_places')
      .select('video_id, name_ko', { count: 'exact' })
      .in('video_id', ids)
      .order('video_id')
      .order('place_order')
      .limit(2000);
    if (error) throw error;
    places = count ?? data.length;
    for (const p of data) byVideo.get(p.video_id)?.push(p.name_ko);
  }
  return {
    videos: done.data.map((v) => ({ id: v.id, title: v.title, city: v.city, places: byVideo.get(v.id) ?? [] })),
    videosDone: ids.length,
    places,
    failures: fails.count ?? 0,
    searches: searches.data.length,
    newVideos: searches.data.reduce((s, r) => s + (r.new_video_count ?? 0), 0),
    pending: pending.count ?? 0,
  };
}

const GREEN = 0x2ecc71;
const YELLOW = 0xf1c40f;
const RED = 0xe74c3c;
const GRAY = 0x95a5a6;

/** 매일 수집이 끝났을 때(성공·실패·중단 모두) 디스코드로 요약을 보냅니다. 웹훅이 없으면 아무것도 안 합니다. */
export async function reportCollect(outcome: CollectOutcome) {
  if (!serverEnv().discordWebhookUrl) return;
  const limit = serverEnv().collectDailyLimit;

  let stats: TodayStats | null = null;
  let statsError: string | null = null;
  if (outcome.kind !== 'skipped') {
    try {
      stats = await todayStats();
    } catch (e) {
      statsError = String(e instanceof Error ? e.message : e).slice(0, 300);
    }
  }

  const reason = outcome.kind === 'finished' || outcome.kind === 'skipped' ? outcome.stopReason : outcome.kind === 'interrupted' ? outcome.reason : outcome.error;
  const limitReached = /도달|한도 초과/.test(reason ?? '') || (stats ? stats.videosDone >= limit : false);

  const head = {
    finished: { title: '✅ 유튜브 수집 완료', color: GREEN },
    skipped: { title: '⏸️ 유튜브 수집 건너뜀', color: GRAY },
    interrupted: { title: '⚠️ 유튜브 수집 중단', color: YELLOW },
    error: { title: '❌ 유튜브 수집 실패', color: RED },
  }[outcome.kind];

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [];
  if (stats) {
    fields.push(
      { name: '읽은 영상', value: `${stats.videosDone} / ${limit}개`, inline: true },
      { name: '뽑은 장소', value: `${stats.places}곳`, inline: true },
      { name: '실패', value: `${stats.failures}건`, inline: true },
      { name: '한도 도달', value: limitReached ? '예' : '아니요', inline: true },
      { name: '유튜브 검색', value: `${stats.searches}회 (새 영상 ${stats.newVideos}개)`, inline: true },
      { name: '대기 중 영상', value: `${stats.pending}개`, inline: true },
    );
  }
  if (reason) fields.push({ name: outcome.kind === 'error' ? '오류' : '멈춘 이유', value: reason.slice(0, 1000) });
  if (statsError) fields.push({ name: '집계 실패', value: statsError });
  const editor = supabaseEditorUrl();
  if (editor) fields.push({ name: '자세히 보기', value: `[Supabase 표 편집기 열기](${editor}) · videos(영상), video_places(장소)` });

  const now = new Date().toISOString();
  const embeds: DiscordEmbed[] = [
    { title: head.title, description: `오늘(한국 시간) 수집 요약 · ${outcome.steps}단계 실행`, color: head.color, fields, timestamp: now },
  ];
  if (stats?.videos.length) {
    embeds.push({ title: `📺 오늘 읽은 영상 ${stats.videos.length}개`, description: videoList(stats.videos), color: head.color });
  }
  await sendDiscord(embeds);
}

/** 디스코드 한 메시지 글자 한도(전체 6,000자, 설명 4,096자) 안에 들어가도록 자릅니다. */
const LIST_MAX = 3600;
const PLACES_SHOWN = 4;

/** 영상마다 한 줄: 제목 링크 · 도시 · 장소 수 — 장소 몇 곳 */
export function videoList(videos: DoneVideo[]) {
  const lines: string[] = [];
  let used = 0;
  for (let i = 0; i < videos.length; i++) {
    const v = videos[i];
    const title = clip(v.title.replace(/[\[\]()*_~`|>]/g, ' ').replace(/\s+/g, ' ').trim(), 40);
    const shown = v.places.slice(0, PLACES_SHOWN).map((p) => clip(p, 20)).join(', ');
    const more = v.places.length > PLACES_SHOWN ? ` 외 ${v.places.length - PLACES_SHOWN}곳` : '';
    const line = `• [${title}](https://youtu.be/${v.id}) · ${v.city ?? '도시 미정'} · 장소 ${v.places.length}곳${shown ? `\n　${shown}${more}` : ''}`;
    if (used + line.length + 1 > LIST_MAX) {
      lines.push(`…외 영상 ${videos.length - i}개(Supabase > videos 표에서 확인)`);
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join('\n');
}

/** Supabase 대시보드 Table Editor 주소. 프로젝트 주소(https://<ref>.supabase.co)에서 ref를 꺼냅니다. */
function supabaseEditorUrl() {
  const ref = publicEnv.supabaseUrl.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
  return ref ? `https://supabase.com/dashboard/project/${ref}/editor` : null;
}

function clip(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
