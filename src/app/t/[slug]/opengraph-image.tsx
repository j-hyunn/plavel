import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { isSupabaseConfigured } from '@/lib/env';
import { isShareSlug, shareDescription } from '@/lib/trips/share';
import { loadSharedTrip } from '@/lib/trips/store';
import { palette } from '@/theme/palette';

/**
 * 카톡 등 공유 미리보기 그림(오픈그래프, WBS 5.2). 1200×630.
 * 여행지·기간·날짜를 코드가 얹습니다. 일러스트(registry의 shareOg)가 나오면 바탕으로 바꿔 끼웁니다.
 * 구글은 부르지 않습니다(미리보기 봇이 열 때마다 비용이 들지 않게).
 */
export const alt = 'Plavel 여행 일정';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const trip = isSupabaseConfigured() && isShareSlug(slug) ? await loadSharedTrip(slug).catch(() => null) : null;
  const [bold, medium, logo] = await Promise.all([
    // 경로를 통째로 적어야 배포 묶음에 이 두 파일만 들어감(폴더째 넣지 않게)
    readFile(join(process.cwd(), 'node_modules/pretendard/dist/public/static/Pretendard-Bold.otf')),
    readFile(join(process.cwd(), 'node_modules/pretendard/dist/public/static/Pretendard-Medium.otf')),
    readFile(join(process.cwd(), 'public/plavel-logo.png')),
  ]);
  const title = trip?.title ?? '대화로 짜는 여행';
  const sub = trip ? shareDescription(trip).split('. ')[0] : '말로 이야기하면 일정·지도·예산을 한 번에';
  const pins = [
    { x: 70, y: 250, c: palette.blue[500] },
    { x: 210, y: 120, c: palette.coral[500] },
    { x: 330, y: 230, c: palette.blue[500] },
  ];

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: palette.gray[50], fontFamily: 'Pretendard', padding: 72 }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flex: 1 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${logo.toString('base64')}`} alt="" width={139} height={80} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ fontSize: 76, fontWeight: 700, color: palette.gray[900], lineHeight: 1.15, letterSpacing: -2 }}>{title}</div>
            <div style={{ fontSize: 36, fontWeight: 500, color: palette.gray[600] }}>{sub}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 28, fontWeight: 500, color: palette.blue[500] }}>
            <div style={{ width: 12, height: 12, borderRadius: 6, background: palette.coral[500] }} />
            Plavel에서 대화로 짠 일정
          </div>
        </div>
        {/* 지도 동선 느낌의 핀 3개와 점선 */}
        <div style={{ display: 'flex', position: 'relative', width: 400, height: 486 }}>
          <svg width="400" height="486" viewBox="0 0 400 486" style={{ position: 'absolute', top: 0, left: 0 }}>
            <path d="M70 250 C 120 150, 170 110, 210 120 S 300 200, 330 230" fill="none" stroke={palette.gray[300]} strokeWidth="6" strokeDasharray="4 14" strokeLinecap="round" />
          </svg>
          {pins.map((p, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: p.x - 36,
                top: p.y - 36,
                width: 72,
                height: 72,
                borderRadius: 36,
                background: p.c,
                border: `6px solid ${palette.gray[0]}`,
                color: palette.gray[0],
                fontSize: 32,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {i + 1}
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Pretendard', data: bold, weight: 700, style: 'normal' },
        { name: 'Pretendard', data: medium, weight: 500, style: 'normal' },
      ],
    },
  );
}
