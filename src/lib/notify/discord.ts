import 'server-only';
import { serverEnv } from '@/lib/env';

export type DiscordEmbed = {
  title: string;
  description?: string;
  /** 왼쪽 띠 색(10진수). 초록 0x2ecc71, 노랑 0xf1c40f, 빨강 0xe74c3c */
  color?: number;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  timestamp?: string;
};

/**
 * 디스코드 채널 웹훅으로 알림을 보냅니다. DISCORD_WEBHOOK_URL이 없으면 조용히 건너뜁니다.
 * 알림이 실패해도 본래 작업은 멈추지 않도록 오류를 던지지 않고 false를 돌려줍니다.
 */
export async function sendDiscord(embed: DiscordEmbed | DiscordEmbed[]): Promise<boolean> {
  const url = serverEnv().discordWebhookUrl;
  if (!url) return false;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'Plavel 수집 알림',
        embeds: (Array.isArray(embed) ? embed : [embed]).slice(0, 10),
        // 글 속 @everyone 등이 실제 멘션이 되지 않게
        allowed_mentions: { parse: [] },
      }),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    if (!res.ok) {
      console.error('[discord] 전송 실패', res.status, (await res.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (e) {
    console.error('[discord] 전송 실패', e);
    return false;
  }
}
