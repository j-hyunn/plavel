import { NextResponse } from 'next/server';
import { aiProvider, isSupabaseConfigured, publicEnv, serverEnv, tossKeyShape, tossPaymentsMode } from '@/lib/env';
import { readCostCaps } from '@/lib/billing/cost-cap';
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
      anthropic: Boolean(env.anthropicApiKey),
      /** 대화·일정 AI: 개발(로컬·미리보기) claude, 운영 openai. AI_PROVIDER로 바꿈 */
      aiProvider: aiProvider(),
      /** 비용 상한(결정 15) 숫자. null이면 상한 없음(7.10에서 정함) */
      aiCostCaps: readCostCaps(),
      discord: Boolean(env.discordWebhookUrl),
      kakaoMap: Boolean(publicEnv.kakaoJsKey),
      googleMaps: Boolean(publicEnv.googleMapsApiKey),
      googleMapsMapId: Boolean(publicEnv.googleMapsMapId),
      googleMapsServer: Boolean(env.googleMapsServerKey),
      tourApi: Boolean(env.tourApiKey),
      kmaWeather: Boolean(env.kmaApiKey),
      openWeather: Boolean(env.openWeatherApiKey),
      /** 환율은 키 없는 공개 API라 늘 켜짐 */
      exchangeRate: true,
      posthog: Boolean(publicEnv.posthogKey),
      /** 'test'·'live'면 들어간 것, 'mismatch'면 키 하나가 빠졌거나 테스트·실결제 키가 섞임 */
      tossPayments: tossPaymentsMode(),
      /** 키마다 test·live·missing(비어 있음)·invalid(모양이 다름, 클라이언트·시크릿이 바뀐 경우 포함) */
      tossKeys: {
        client: tossKeyShape(publicEnv.tossClientKey, 'c'),
        secret: tossKeyShape(env.tossSecretKey, 's'),
      },
    },
  });
}
