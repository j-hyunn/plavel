import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Footprints, Plane, PlaneLanding, Zap } from 'lucide-react';
import { ConditionBar } from './ConditionBar';
import { ChipQuestion } from './ChipQuestion';
import { GeneratingStatus } from './GeneratingStatus';

const meta = { title: '컴포넌트/대화', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** 대화 화면 위에 붙는 조건 요약. 아직 모르는 조건은 흐리게 "미정". 누르면 그 조건을 고칩니다. */
export const 조건_요약_바: Story = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-3">
      <ConditionBar dates="12/20–12/23 (3박 4일)" people="3명" budget="1인 70만 원" flight="항공권 아직" />
      <ConditionBar dates="12월 둘째 주 금요일부터" people="3명" />
      <ConditionBar dates="1/22(금)–1/24(일) · 2박 3일" people="3명" budget="예산 보통 (기본)" flight="KTX" flightTrip={false} />
    </div>
  ),
};

/** 빠진 조건만 칩으로 되묻습니다. 질문은 최대 3번. */
export const 질문과_칩: Story = {
  render: () => {
    const [flight, setFlight] = useState<string[]>([]);
    const [walk, setWalk] = useState<string[]>(['normal']);
    const [likes, setLikes] = useState<string[]>(['food']);
    return (
      <div className="flex max-w-xl flex-col gap-8">
        <ChipQuestion
          step="1/3"
          question="항공권은 이미 있나요?"
          value={flight}
          onChange={setFlight}
          options={[{ value: 'have', label: '있어요', icon: <PlaneLanding /> }, { value: 'not', label: '아직이에요', icon: <Plane /> }]}
        />
        <ChipQuestion
          step="2/3"
          question="하루에 얼마나 걸어도 괜찮아요?"
          value={walk}
          onChange={setWalk}
          options={[{ value: 'less', label: '적게', icon: <Footprints /> }, { value: 'normal', label: '보통' }, { value: 'more', label: '많이 걸어도 OK', icon: <Zap /> }]}
        />
        <ChipQuestion
          multiple
          step="3/3"
          question="이번 여행에서 꼭 하고 싶은 건요?"
          value={likes}
          onChange={setLikes}
          options={[{ value: 'food', label: '맛집' }, { value: 'shop', label: '쇼핑' }, { value: 'museum', label: '박물관' }, { value: 'nature', label: '자연' }, { value: 'night', label: '야경' }]}
        />
      </div>
    );
  },
};

/** AI가 계획을 만드는 동안. 로고 그라데이션 막대가 흐르고 단계가 하나씩 끝납니다. */
export const 생성_중: Story = {
  render: () => (
    <GeneratingStatus
      className="max-w-md"
      steps={[
        { label: '조건 정리', state: 'done' },
        { label: '유튜브 영상에서 장소 찾기', state: 'done' },
        { label: '날짜별 동선 짜기', state: 'active' },
        { label: '영업시간·이동시간 확인', state: 'pending' },
        { label: '예산 계산', state: 'pending' },
      ]}
    />
  ),
};
