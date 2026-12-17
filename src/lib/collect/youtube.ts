import 'server-only';

const API = 'https://www.googleapis.com/youtube/v3';

export type FoundVideo = {
  id: string;
  title: string;
  channelId: string | null;
  channelTitle: string | null;
  publishedAt: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
};

type VideoItem = {
  id: string;
  snippet?: { title?: string; channelId?: string; channelTitle?: string; publishedAt?: string; thumbnails?: Record<string, { url?: string }> };
  contentDetails?: { duration?: string };
  status?: { privacyStatus?: string };
};

/** videos.list 항목 하나를 저장할 모양으로. 조회수·좋아요 수(통계)는 받지도 저장하지도 않음(정책 III.E.4) */
export function toFoundVideo(v: VideoItem): FoundVideo {
  return {
    id: v.id,
    title: v.snippet?.title ?? '',
    channelId: v.snippet?.channelId ?? null,
    channelTitle: v.snippet?.channelTitle ?? null,
    publishedAt: v.snippet?.publishedAt ?? null,
    durationSeconds: parseIsoDuration(v.contentDetails?.duration),
    thumbnailUrl: v.snippet?.thumbnails?.high?.url ?? v.snippet?.thumbnails?.default?.url ?? null,
  };
}

/** PT1H2M3S → 3723 */
export function parseIsoDuration(iso: string | undefined): number | null {
  if (!iso) return null;
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return null;
  const [, d, h, min, s] = m.map((x) => Number(x ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

async function get(path: string, params: Record<string, string>, key: string) {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  url.searchParams.set('key', key);
  const res = await fetch(url, { cache: 'no-store' });
  const body = await res.json();
  if (!res.ok) throw new Error(`YouTube ${path} ${res.status}: ${body?.error?.message ?? 'unknown'}`);
  return body;
}

/**
 * 여행 브이로그를 찾습니다. search.list(할당량 100) 1번 + videos.list(1) 1번.
 * 4~20분 영상(videoDuration=medium)만: Gemini 무료 등급 하루 8시간 안에 30개가 들어가도록.
 */
export async function searchTravelVideos(query: string, pageToken: string | null, key: string) {
  const search = await get(
    'search',
    {
      part: 'snippet',
      type: 'video',
      q: query,
      maxResults: '50',
      regionCode: 'KR',
      relevanceLanguage: 'ko',
      videoDuration: 'medium',
      videoEmbeddable: 'true',
      order: 'relevance',
      pageToken: pageToken ?? '',
    },
    key,
  );
  const ids: string[] = (search.items ?? []).map((it: { id?: { videoId?: string } }) => it.id?.videoId).filter(Boolean);
  let videos: FoundVideo[] = [];
  if (ids.length) {
    const detail = await get('videos', { part: 'snippet,contentDetails,status', id: ids.join(','), maxResults: '50' }, key);
    videos = ((detail.items ?? []) as VideoItem[])
      .filter((v) => v.status?.privacyStatus === 'public')
      .map(toFoundVideo)
      .filter((v: FoundVideo) => !/#shorts/i.test(v.title));
  }
  return {
    videos,
    resultCount: ids.length,
    nextPageToken: (search.nextPageToken as string | undefined) ?? null,
    quotaUnits: 100 + (ids.length ? 1 : 0),
  };
}

/**
 * 저장해 둔 영상의 API 값을 다시 받습니다(30일 규칙). videos.list 50개에 1단위.
 * 돌려준 목록에 없는 ID는 삭제·비공개 등으로 더 볼 수 없는 영상입니다. 일부 공개(unlisted)는 그대로 둡니다.
 */
export async function fetchVideos(ids: string[], key: string): Promise<{ videos: Array<FoundVideo & { privacyStatus: string | null }>; quotaUnits: number }> {
  const out: Array<FoundVideo & { privacyStatus: string | null }> = [];
  let quotaUnits = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const detail = await get('videos', { part: 'snippet,contentDetails,status', id: batch.join(','), maxResults: '50' }, key);
    quotaUnits += 1;
    for (const v of (detail.items ?? []) as VideoItem[]) out.push({ ...toFoundVideo(v), privacyStatus: v.status?.privacyStatus ?? null });
  }
  return { videos: out, quotaUnits };
}
