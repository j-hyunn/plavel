/**
 * 환경 변수 모음. 값은 Vercel 프로젝트 설정(또는 로컬 .env.local)에 넣습니다. 목록과 설명은 .env.example.
 * 키가 아직 없어도 앱은 뜨고, 그 기능만 "준비 중"으로 보입니다.
 */

/** 브라우저에서도 쓰는 공개 값 (NEXT_PUBLIC_*) */
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? '',
  /** 국내 지도(카카오맵 JavaScript SDK) 키. 카카오 앱에 등록한 Web 도메인에서만 동작 */
  kakaoJsKey: process.env.NEXT_PUBLIC_KAKAO_JS_KEY ?? '',
  /** 해외 지도 그리기용 브라우저 키. HTTP 리퍼러(plavel.me, localhost:3000)와 Maps JavaScript API로 제한된 키 */
  googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '',
  /** 고급 마커·벡터 지도용 지도 ID(선택) */
  googleMapsMapId: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID ?? '',
  /** 행동 분석(PostHog) 프로젝트 키(phc_...). 브라우저에 보여도 되는 공개 키. 비우면 분석만 꺼짐 */
  posthogKey: process.env.NEXT_PUBLIC_POSTHOG_KEY ?? '',
  /** PostHog 데이터 저장 위치 주소(US Cloud 기본) */
  posthogHost: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
  /** 토스페이먼츠 클라이언트 키(test_ck_… / live_ck_…). 결제창을 띄울 때 브라우저에서 씀 */
  tossClientKey: (process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY ?? '').trim(),
};

export function isSupabaseConfigured() {
  return Boolean(publicEnv.supabaseUrl && publicEnv.supabasePublishableKey);
}

/** 서버에서만 읽는 비밀 값. 클라이언트 코드에서 부르지 마세요. */
export function serverEnv() {
  return {
    supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
    cronSecret: process.env.CRON_SECRET ?? '',
    youtubeApiKey: process.env.YOUTUBE_API_KEY ?? '',
    /** 해외 장소 검색(Places API New)·경로(Routes API)용 서버 키. 브라우저로 보내지 마세요 */
    googleMapsServerKey: process.env.GOOGLE_MAPS_SERVER_KEY ?? '',
    /** 공공데이터포털 TourAPI(국내 영업시간) 일반 인증키 */
    tourApiKey: process.env.TOUR_API_KEY ?? '',
    /** 기상청 단기·중기예보(공공데이터포털). 같은 포털 계정이면 키가 같아서 비우면 TOUR_API_KEY를 씁니다 */
    kmaApiKey: process.env.KMA_API_KEY || process.env.TOUR_API_KEY || '',
    /** 해외 날씨: OpenWeather 무료 5일 예보(카드 등록 없음) */
    openWeatherApiKey: process.env.OPENWEATHER_API_KEY ?? '',
    /** 환율: 한국수출입은행 현재환율 API 인증키 */
    koreaeximApiKey: process.env.KOREAEXIM_API_KEY ?? '',
    geminiApiKey: process.env.GEMINI_API_KEY ?? '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    openaiApiKey: process.env.OPENAI_API_KEY ?? '',
    /** 개발 중 AI(Claude). 비우면 로컬에선 `ant auth login` 프로필을 SDK가 찾아 씁니다 */
    anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
    /** 토스페이먼츠 시크릿 키(test_sk_… / live_sk_…). 결제 승인·환불용. 브라우저로 보내지 마세요 */
    tossSecretKey: (process.env.TOSS_SECRET_KEY ?? '').trim(),
    /** 매일 수집 결과를 보낼 디스코드 채널 웹훅 주소. 없으면 알림을 건너뜁니다. */
    discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL ?? '',
    /** 일정 생성 모델(결정 14: terra 고정) */
    openaiPlanModel: process.env.OPENAI_PLAN_MODEL || 'gpt-6.1-terra',
    /** 조건 이해(대화 중 빠진 조건 묻기) 모델. 토큰 추정 문서 기준 terra */
    openaiChatModel: process.env.OPENAI_CHAT_MODEL || 'gpt-6.1-terra',
    /** 개발 중 조건 이해 모델(Claude) */
    anthropicChatModel: process.env.ANTHROPIC_CHAT_MODEL || 'claude-sonnet-5-5',
    /** 하루에 처리할 영상 수(Gemini 무료 등급 기준 30) */
    collectDailyLimit: intEnv('COLLECT_DAILY_LIMIT', 30),
    /** 하루에 Gemini로 읽을 영상 길이 합계 상한(초). 무료 등급 유튜브 하루 8시간보다 조금 낮게 */
    collectDailyVideoSeconds: intEnv('COLLECT_DAILY_VIDEO_SECONDS', 7 * 3600),
  };
}

export type AiProvider = 'claude' | 'openai';

/**
 * 대화·일정 AI를 어디로 보낼지. 개발(로컬·미리보기)은 Claude, 운영(Vercel production)은 OpenAI.
 * AI_PROVIDER=claude|openai로 직접 고를 수 있습니다.
 */
export function aiProvider(): AiProvider {
  const v = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (v === 'claude' || v === 'openai') return v;
  return process.env.VERCEL_ENV === 'production' ? 'openai' : 'claude';
}

function intEnv(name: string, fallback: number) {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

type TossKeyShape = 'test' | 'live' | 'missing' | 'invalid';

/** 키 하나의 모양. 값은 내보내지 않고 앞부분만 봅니다. kind: 'c' 클라이언트, 's' 시크릿 */
export function tossKeyShape(value: string, kind: 'c' | 's'): TossKeyShape {
  const v = value.trim();
  if (!v) return 'missing';
  const m = new RegExp(`^(test|live)_g?${kind}k_`).exec(v);
  return m ? (m[1] as 'test' | 'live') : 'invalid';
}

/**
 * 토스페이먼츠 키 상태. 두 키가 모두 있고 같은 종류(테스트끼리, 실결제끼리)일 때만 'test' 또는 'live'.
 * 하나만 있거나 섞여 있으면 'mismatch', 둘 다 없으면 null.
 */
export function tossPaymentsMode(
  clientKey = publicEnv.tossClientKey,
  secretKey = process.env.TOSS_SECRET_KEY ?? '',
): 'test' | 'live' | 'mismatch' | null {
  const client = tossKeyShape(clientKey, 'c');
  const secret = tossKeyShape(secretKey, 's');
  if (client === 'missing' && secret === 'missing') return null;
  if (client !== secret || client === 'missing' || client === 'invalid') return 'mismatch';
  return client;
}
