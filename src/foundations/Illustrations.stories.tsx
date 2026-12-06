import type { Meta, StoryObj } from '@storybook/react-vite';
import { Illustration } from '../components/Illustration';
import { illustrations, type IllustrationId } from '../assets/illustrations/registry';

const meta = { title: '기초/일러스트 목록', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const ids = Object.keys(illustrations) as IllustrationId[];

/** v1에 필요한 일러스트 6곳. "준비 중"은 아직 자리표시이고, 그림을 넣으면 "교체됨"으로 바뀝니다. */
export const 전체: Story = {
  render: () => {
    const done = ids.filter((id) => illustrations[id].src).length;
    return (
      <div className="flex flex-col gap-6">
        <p className="text-body text-fg-secondary">
          {ids.length}곳 중 <b className="text-fg">{done}곳 교체됨</b>. 교체는 src/assets/illustrations/registry.ts의 src만 바꾸면 돼요.
        </p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-6">
          {ids.map((id) => {
            const item = illustrations[id];
            return (
              <div key={id} className="flex flex-col gap-3 rounded-xl border border-line-subtle bg-surface p-4">
                <div className="flex min-h-[200px] items-center justify-center overflow-hidden">
                  <Illustration name={id} className={id === 'shareOg' ? 'w-full' : undefined} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-subtitle font-semibold text-fg">{item.title}</span>
                  <span className={item.src ? 'text-caption font-semibold text-success-fg' : 'text-caption font-semibold text-fg-tertiary'}>
                    {item.src ? '교체됨' : '준비 중'}
                  </span>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-secondary">
                  <dt className="text-fg-tertiary">위치</dt><dd className="text-fg-secondary">{item.where}</dd>
                  <dt className="text-fg-tertiary">내용</dt><dd className="text-fg-secondary">{item.idea}</dd>
                  <dt className="text-fg-tertiary">크기</dt><dd className="text-fg-secondary">{item.size[0]}×{item.size[1]} {id === 'shareOg' ? '(이 크기 그대로)' : '(2배로 제작)'}</dd>
                  <dt className="text-fg-tertiary">이름</dt><dd className="font-mono text-fg-secondary">{id}</dd>
                </dl>
              </div>
            );
          })}
        </div>
      </div>
    );
  },
};
