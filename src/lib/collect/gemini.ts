import 'server-only';

const API = 'https://generativelanguage.googleapis.com/v1beta';

/** 영상에서 뽑는 장소 하나 (/mnt/project-files/gemini-youtube-test 스크립트와 같은 형식) */
export type ExtractedPlace = {
  order: number;
  day?: number | null;
  name_ko: string;
  name_local: string;
  category: '관광지' | '식당' | '카페' | '쇼핑' | '숙소' | '교통' | '기타';
  timestamp: string;
  /** 출연자가 그곳에서 한 것·먹은 것과 반응(한국어) */
  note?: string;
  /** 웨이팅·예약·추천 시간대·결제 같은 실용 정보. 없으면 빈 문자열 */
  tip?: string;
  confidence: 'high' | 'medium' | 'low';
};

export type Extraction = { city?: string; places: ExtractedPlace[] };

const PROMPT = `이 여행 영상에서 출연자가 실제로 방문한 장소를 방문 순서대로 모두 뽑아줘.
규칙:
- 영상에 실제로 나오거나 언급된 장소만. 지어내지 말 것.
- 장소 이름은 현지 표기(가능하면 원어)와 한국어 표기를 함께.
- 각 장소가 처음 나오는 영상 시각(MM:SS 또는 H:MM:SS)을 적을 것.
- 몇째 날인지 알 수 있으면 day에 적고, 모르면 null.
- 확신이 낮으면 confidence를 low로.
- note: 모든 장소에 꼭 쓸 것. 출연자가 그곳에서 한 것·먹은 것과 반응을 한국어 40자 안으로(예: "짬뽕순두부를 먹고 맵지만 맛있다고 함", "거북선 내부를 구경함"). 영상에 나온 것만, 영어로 쓰지 말 것.
- tip: 영상에서 말하거나 보여 준 실용 정보(웨이팅 시간, 예약 필요, 추천 시간대, 현금만, 주차 등)를 한국어 40자 안으로. 없으면 빈 문자열.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    city: { type: 'STRING' },
    places: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          order: { type: 'INTEGER' },
          day: { type: 'INTEGER', nullable: true },
          name_ko: { type: 'STRING' },
          name_local: { type: 'STRING' },
          category: { type: 'STRING', enum: ['관광지', '식당', '카페', '쇼핑', '숙소', '교통', '기타'] },
          timestamp: { type: 'STRING' },
          note: { type: 'STRING' },
          tip: { type: 'STRING' },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
        },
        required: ['order', 'name_ko', 'name_local', 'category', 'timestamp', 'note', 'tip', 'confidence'],
      },
    },
  },
  required: ['places'],
};

export class GeminiError extends Error {
  constructor(
    message: string,
    /** rate: 한도 초과 · busy: Gemini 서버 혼잡(5xx, 영상 탓 아님) · video: 이 영상만 문제(비공개 등) · other */
    readonly kind: 'rate' | 'busy' | 'video' | 'other',
    /** 분당 한도(토큰·요청)에 걸려 잠깐 기다리면 되는 경우, 기다릴 시간(ms). 하루 한도면 비어 있음 */
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

/** 유튜브 링크를 Gemini에 그대로 넘겨 장소·순서를 뽑습니다. 저해상도로 토큰을 약 1/3로 줄입니다. */
export async function extractPlacesFromYoutube(videoId: string, opts: { apiKey: string; model: string; timeoutMs: number }) {
  const body = {
    contents: [
      {
        parts: [
          { fileData: { fileUri: `https://www.youtube.com/watch?v=${videoId}`, mimeType: 'video/*' } },
          { text: PROMPT },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: SCHEMA,
      mediaResolution: 'MEDIA_RESOLUTION_LOW',
    },
  };
  const res = await fetch(`${API}/models/${opts.model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': opts.apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts.timeoutMs),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = `Gemini ${res.status}: ${json?.error?.message ?? res.statusText}`.slice(0, 1000);
    if (res.status === 429) throw new GeminiError(msg, 'rate', perMinuteRetryMs(json, msg));
    if (res.status === 400 || res.status === 403 || res.status === 404) throw new GeminiError(msg, 'video');
    // 503 "high demand" 등 서버 쪽 문제: 영상 탓이 아니니 시도 횟수를 쓰지 않고 나중에 다시 합니다.
    if (res.status >= 500) throw new GeminiError(msg, 'busy');
    throw new GeminiError(msg, 'other');
  }
  const text: string = (json.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  let data: Extraction;
  try {
    data = JSON.parse(text);
  } catch {
    throw new GeminiError(`Gemini 응답을 읽지 못함: ${text.slice(0, 200)}`, 'other');
  }
  const usage = json.usageMetadata ?? {};
  return {
    data: { ...data, places: Array.isArray(data.places) ? data.places : [] },
    inputTokens: (usage.promptTokenCount as number | undefined) ?? null,
    outputTokens: (usage.candidatesTokenCount as number | undefined) ?? null,
  };
}

/**
 * 429가 분당 한도(무료 등급 입력 토큰 25만/분 등)인지 보고, 그렇다면 기다릴 시간을 돌려줍니다.
 * 하루 한도(PerDay)면 undefined: 그날은 그만해야 합니다.
 */
export function perMinuteRetryMs(json: unknown, msg: string): number | undefined {
  const details = ((json as { error?: { details?: Array<Record<string, unknown>> } })?.error?.details ?? []) as Array<
    Record<string, unknown>
  >;
  const ids = details
    .flatMap((d) => (Array.isArray(d.violations) ? (d.violations as Array<{ quotaId?: string }>) : []))
    .map((v) => v.quotaId ?? '');
  const perDay = ids.some((id) => /PerDay/i.test(id)) || /per day/i.test(msg);
  const perMinute = ids.some((id) => /PerMinute/i.test(id)) || /per minute/i.test(msg);
  if (perDay || !perMinute) return undefined;
  const retryInfo = details.find((d) => typeof d.retryDelay === 'string')?.retryDelay as string | undefined;
  const sec = Number((retryInfo ?? msg.match(/retry in ([\d.]+)s/i)?.[1] ?? '60').replace(/s$/, ''));
  return Math.min(65_000, Math.max(5_000, Math.ceil((Number.isFinite(sec) ? sec : 60) * 1000) + 2_000));
}

/** "12:34" / "1:02:03" → 초 */
export function timestampToSeconds(ts: string | undefined): number | null {
  if (!ts) return null;
  const parts = ts.trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}
