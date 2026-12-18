import type { Meta, StoryObj } from '@storybook/react-vite';
import { AiMessage } from './ChatMessage';
import { Markdown } from './Markdown';

const reply = `신주쿠에 묵으면서 시부야 중심으로 쇼핑과 맛집을 모았고, 마지막 날은 아사쿠사에서 공항으로 가도록 짰어요.

### 이렇게 짠 이유
- 늦은 밤에 도착해서 첫날은 신주쿠에서 식사 한 끼만 넣었어요
- 쇼핑과 맛집이 관심사라 둘째 날은 시부야를 중심으로 했어요

### 여행 구성
| 날짜 | 지역 | 이날의 핵심 |
| --- | --- | --- |
| **1일차** 2/19(금) | 신주쿠 | 숙소가 있는 신주쿠에서 든든한 저녁 한 끼만 먹어요. |
| **2일차** 2/20(토) | 시부야·하라주쿠 | 신궁에서 시작해 해 질 무렵 전망대를 보고 저녁을 먹어요. |
| **3일차** 2/21(일) | 아사쿠사 | 공항 가는 길에 아사쿠사만 돌아요. |

### 이번 여행에서 꼭 챙길 곳
- **시부야 스카이** — 해 질 녘 도쿄 전망

### 예산
**1인 약 70만 원**, 3명이면 약 209만 원이에요. 1인 예산 700,000원에 거의 꽉 차요(1,900원 남아요).

| 항목 | 1인 | 어떻게 셈했나 |
| --- | --- | --- |
| 항공 | 350,000원 | 왕복 이코노미 대략 350,000원(어른 1명) |
| 식비 | 135,650원 (16,300 JPY) | 식당 4번·카페 1번 + 아침 2번 |

쇼핑·기념품 비용은 위 금액에 들어 있지 않아서 예산이 빠듯해요.`;

const meta = { title: '컴포넌트/Markdown', component: Markdown, args: { children: reply } } satisfies Meta<typeof Markdown>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 대화 속 일정 답장(composePlanReply) */
export const 일정_답장: Story = {
  render: (args) => (
    <div className="w-chat-panel">
      <AiMessage>
        <Markdown {...args} />
      </AiMessage>
    </div>
  ),
};

/** 모바일 대화 폭(화면 전체, 좌우 여백 20) */
export const 모바일: Story = {
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <div className="flex flex-col gap-6 px-5 py-6">
      <AiMessage>
        <Markdown {...args} />
      </AiMessage>
    </div>
  ),
};
