import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';

const meta = { title: '기초', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** 현재 테마에서 CSS 변수가 실제로 어떤 값인지 읽습니다. */
function useVar(name: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    const read = () => ref.current && setValue(getComputedStyle(ref.current).getPropertyValue(name).trim());
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, [name]);
  return [ref, value] as const;
}

function Swatch({ name, usage }: { name: string; usage: string }) {
  const [ref, value] = useVar(`--${name}`);
  return (
    <div ref={ref} className="flex items-center gap-3 py-2">
      <span className="size-12 shrink-0 rounded-md border border-line-subtle" style={{ background: `var(--${name})` }} />
      <div className="flex min-w-0 flex-col">
        <span className="text-label font-semibold text-fg">{name} <span className="font-normal text-fg-tertiary">{value}</span></span>
        <span className="text-secondary text-fg-secondary">{usage}</span>
      </div>
    </div>
  );
}

const COLOR_GROUPS: Array<[string, Array<[string, string]>]> = [
  ['브랜드', [
    ['primary', '로고 블루. 주 버튼, 선택된 탭, 내 말풍선. Tailwind: bg-primary'],
    ['primary-hover', '주 버튼에 마우스를 올렸을 때'],
    ['primary-pressed', '주 버튼 누름'],
    ['primary-soft', '선택된 칩 바탕. Tailwind: bg-primary-soft'],
    ['accent', '코랄 포인트. 지도 동선, 추천. 버튼에 쓰지 않음'],
    ['accent-strong', '코랄 위 흰 굵은 글자(지도 핀)'],
    ['accent-soft', '추천 배지 바탕'],
  ]],
  ['바탕', [
    ['bg', '화면 바탕. Tailwind: bg-bg'],
    ['surface', '카드, 시트, 탭바'],
    ['surface-raised', '떠 있는 카드. 다크에선 한 단계 밝게'],
    ['surface-sunken', '입력창 바탕, 탭 트랙'],
    ['surface-hover', '마우스 올림 바탕'],
  ]],
  ['글자 (Tailwind: text-fg, text-fg-secondary …)', [
    ['text-primary', '본문과 제목'],
    ['text-secondary', '보조 설명'],
    ['text-tertiary', '캡션, 시간·거리'],
    ['text-placeholder', '입력 힌트 전용'],
    ['text-link', '링크, 출처'],
  ]],
  ['선', [
    ['border-subtle', '구분선. Tailwind: border-line-subtle'],
    ['border-default', '입력창·보조 버튼 테두리. Tailwind: border-line'],
    ['border-focus', '키보드 포커스 링'],
  ]],
  ['상태', [
    ['success', '영업 중, 완료'],
    ['warning', '곧 마감'],
    ['danger', '휴무, 오류'],
  ]],
  ['지도', [
    ['map-pin', '장소 핀(하루 보기)'],
    ['map-pin-selected', '선택된 핀'],
    ['map-route', '하루 동선 선'],
    ['day-1', '전체 보기 1일차'], ['day-2', '2일차'], ['day-3', '3일차'], ['day-4', '4일차'], ['day-5', '5일차'], ['day-6', '6일차'], ['day-7', '7일차'],
  ]],
];

/** 오른쪽 위 테마 버튼(붓 아이콘)으로 라이트·다크를 바꿔 보세요. 값이 함께 바뀝니다. */
export const 색: Story = {
  render: () => (
    <div className="grid gap-8 md:grid-cols-2">
      {COLOR_GROUPS.map(([title, items]) => (
        <section key={title}>
          <h3 className="mb-2 text-title text-fg">{title}</h3>
          {items.map(([n, u]) => <Swatch key={n} name={n} usage={u} />)}
        </section>
      ))}
    </div>
  ),
};

const TYPE: Array<[string, string, string]> = [
  ['text-large-title', '28/36 · 700', '도쿄 3박 4일'],
  ['text-title', '20/28 · 700', '1일차 · 12월 20일 (토)'],
  ['text-subtitle', '18/26 · 600', '시부야 스카이'],
  ['text-body', '16/24 · 400', '오전엔 아사쿠사를 걷고 점심은 근처 텐동집이 좋아요.'],
  ['text-body-strong', '16/24 · 600', '총 예산 1,240,000원'],
  ['text-label', '14/20 · 500', '항공권 있음'],
  ['text-secondary', '14/20 · 400', '도보 12분 · 영업 10:00–22:00'],
  ['text-caption', '12/16 · 500', '출처: 유튜브 영상'],
  ['text-numeric', '16/24 · 600 · 고정폭 숫자', '₩ 1,240,000'],
];

/** Pretendard, 본문 16 기준. 클래스 이름 그대로 Tailwind에서 씁니다. */
export const 글자: Story = {
  render: () => (
    <div className="flex flex-col divide-y divide-line-subtle">
      {TYPE.map(([cls, spec, sample]) => (
        <div key={cls} className="grid gap-1 py-4 md:grid-cols-[220px_1fr] md:items-baseline">
          <div className="flex flex-col"><code className="text-label text-fg">{cls}</code><span className="text-caption text-fg-tertiary">{spec}</span></div>
          <span className={`${cls} text-fg`}>{sample}</span>
        </div>
      ))}
    </div>
  ),
};

/** 4pt 단위. Tailwind 기본 간격과 같아서 p-4 = 16px, px-5 = 20px. */
export const 간격: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      {[[1, 4, '아이콘과 글자 사이'], [2, 8, '칩 사이'], [3, 12, '카드 안 요소 사이'], [4, 16, '카드 안쪽 여백'], [5, 20, '화면 좌우 여백'], [6, 24, '섹션 사이'], [8, 32, '큰 섹션 사이'], [12, 48, '빈 화면 여백'], [16, 64, '온보딩 여백']].map(([k, px, u]) => (
        <div key={k} className="flex items-center gap-4">
          <code className="w-24 text-label text-fg">space-{k}</code>
          <span className="h-4 rounded-sm bg-primary" style={{ width: `${px}px` }} />
          <span className="text-secondary text-fg-secondary">{px}px · {u}</span>
        </div>
      ))}
    </div>
  ),
};

/** 많이 둥글게: 버튼·칩은 알약형, 카드·시트는 20. */
export const 모서리: Story = {
  render: () => (
    <div className="flex flex-wrap gap-6">
      {[['rounded-sm', '8 · 작은 배지'], ['rounded-md', '12 · 썸네일'], ['rounded-lg', '16 · 사진'], ['rounded-xl', '20 · 카드, 시트'], ['rounded-full', '알약 · 버튼, 칩']].map(([c, u]) => (
        <div key={c} className="flex flex-col items-center gap-2">
          <span className={`h-20 w-28 border border-line bg-primary-soft ${c}`} />
          <code className="text-label text-fg">{c}</code>
          <span className="text-caption text-fg-tertiary">{u}</span>
        </div>
      ))}
    </div>
  ),
};

/** 연하고 넓게. 다크 테마에선 그림자 대신 밝은 바탕으로 구분합니다. */
export const 그림자: Story = {
  render: () => (
    <div className="flex flex-wrap gap-8 p-4">
      {[['shadow-sm', '목록 카드'], ['shadow-md', '지도 위 카드, 떠 있는 입력창'], ['shadow-lg', '바텀시트, 사이드 패널']].map(([c, u]) => (
        <div key={c} className={`flex h-28 w-48 flex-col justify-end rounded-xl bg-surface-raised p-4 dark:border dark:border-line-subtle ${c}`}>
          <code className="text-label text-fg">{c}</code>
          <span className="text-caption text-fg-tertiary">{u}</span>
        </div>
      ))}
    </div>
  ),
};
