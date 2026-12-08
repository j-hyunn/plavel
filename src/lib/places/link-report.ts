import 'server-only';
import { publicEnv, serverEnv } from '@/lib/env';
import { sendDiscord } from '@/lib/notify/discord';
import { linkSummary } from './link';

type LinkReport = {
  matched: number;
  reused: number;
  unmatched: number;
  skipped: number;
  errors: number;
  hoursChecked: number;
  hoursFound: number;
  googleCalls: number;
  kakaoCalls: number;
  stopReason?: string;
  steps: number;
  failed?: boolean;
};

/** 장소 연결이 끝나면 디스코드로 오늘 결과와 전체 현황을 보냅니다. 웹훅이 없으면 건너뜀. */
export async function reportLink(r: LinkReport) {
  if (!serverEnv().discordWebhookUrl) return;
  let total: Awaited<ReturnType<typeof linkSummary>> | null = null;
  try {
    total = await linkSummary();
  } catch {
    // 집계 실패는 무시하고 오늘 숫자만 보냄
  }
  const ref = publicEnv.supabaseUrl.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
  const all = total ? total.matched + total.unmatched + total.skipped + total.pending : 0;
  const fields = [
    { name: '새로 연결', value: `${r.matched}곳 (같은 이름 재사용 ${r.reused})`, inline: true },
    { name: '못 찾음', value: `${r.unmatched}곳`, inline: true },
    { name: '제외', value: `${r.skipped}곳 (일반 명칭·다른 지역)`, inline: true },
    { name: '오류', value: `${r.errors}건`, inline: true },
    { name: 'API 호출', value: `카카오 ${r.kakaoCalls} · 구글 ${r.googleCalls}`, inline: true },
    { name: '영업시간(TourAPI)', value: `${r.hoursChecked}곳 확인, ${r.hoursFound}곳 있음`, inline: true },
  ];
  if (total) {
    fields.push({
      name: '전체 현황',
      value: `연결 ${total.matched} · 못 찾음 ${total.unmatched} · 제외 ${total.skipped} · 대기 ${total.pending} (모두 ${all})\n국내 영업시간: ${total.hoursChecked}곳 중 ${total.hoursFound}곳 있음`,
      inline: false,
    });
  }
  if (r.stopReason) fields.push({ name: r.failed ? '오류' : '멈춘 이유', value: r.stopReason.slice(0, 1000), inline: false });
  if (ref) fields.push({ name: '못 찾은 목록', value: `[Supabase에서 unmatched_video_places 보기](https://supabase.com/dashboard/project/${ref}/editor)`, inline: false });
  await sendDiscord({
    title: r.failed ? '❌ 장소 연결 실패' : '📍 영상 속 장소 연결',
    description: `${r.steps}단계 실행`,
    color: r.failed ? 0xe74c3c : 0x3498db,
    fields,
    timestamp: new Date().toISOString(),
  });
}
