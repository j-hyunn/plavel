import { NextResponse } from 'next/server';
import { isSupabaseConfigured, publicEnv, serverEnv, tossPaymentsMode } from '@/lib/env';
import { isKakaoConfigured } from '@/lib/kakao';

export const dynamic = 'force-dynamic';

/** 배포 확인용. 어떤 키가 들어 있는지만 알려 주고 값은 보여 주지 않습니다. */
export function GET() {
  const env = serverEnv();
  return NextResponse.json({
    ok: true,
    region: process.env.VERCEL_REGION ?? null,
    configured: {
      supabase: isSupabaseConfigured(),
      supabaseSecret: Boolean(env.supabaseSecretKey),
      kakao: isKakaoConfigured(),
      cronSecret: Boolean(env.cronSecret),
      youtube: Boolean(env.youtubeApiKey),
      gemini: Boolean(env.geminiApiKey),
      openai: Boolean(env.openaiApiKey),
      discord: Boolean(env.discordWebhookUrl),
      kakaoMap: Boolean(publicEnv.kakaoJsKey),
      googleMaps: Boolean(publicEnv.googleMapsApiKey),
      googleMapsMapId: Boolean(publicEnv.googleMapsMapId),
      googleMapsServer: Boolean(env.googleMapsServerKey),
      tourApi: Boolean(env.tourApiKey),
      kmaWeather: Boolean(env.kmaApiKey),
      openWeather: Boolean(env.openWeatherApiKey),
      exchangeRate: Boolean(env.koreaeximApiKey),
      posthog: Boolean(publicEnv.posthogKey),
      /** 'test'·'live'면 들어간 것, 'mismatch'면 키 하나가 빠졌거나 테스트·실결제 키가 섞임 */
      tossPayments: tossPaymentsMode(),
    },
  });
}
