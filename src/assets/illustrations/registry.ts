/**
 * v1 일러스트 목록 (2026-12-06 확정, 그림은 나중에 교체).
 *
 * 교체 방법: 그림 파일을 이 폴더에 넣고(예: onboarding.png),
 * 해당 항목의 src를 `new URL('./onboarding.png', import.meta.url).href`로 바꾸면 끝.
 * src가 null인 동안은 <Illustration>이 같은 크기의 자리표시를 그립니다.
 * Storybook "기초/일러스트 목록"에서 6개 자리와 교체 여부를 한눈에 확인할 수 있어요.
 */
export type IllustrationItem = {
  /** 목록에서 보이는 이름 */
  title: string;
  /** 어느 화면에 들어가는지 */
  where: string;
  /** 그림 내용 제안 */
  idea: string;
  /** 화면에 보이는 크기 [가로, 세로] px. 공유 미리보기 외에는 2배 해상도로 만들 것 */
  size: [number, number];
  alt: string;
  /** 그림 파일 주소. 아직 없으면 null */
  src: string | null;
};

export const illustrations = {
  onboarding: {
    title: '로그인·소개',
    where: '처음 들어온 사람이 카카오 로그인 전에 보는 화면',
    idea: '"대화로 여행을 짠다" 느낌. 비행기·지도·핀',
    size: [280, 280],
    alt: '지도 위를 나는 비행기',
    src: null,
  },
  emptyTrips: {
    title: '내 여행 비어 있음',
    where: '내 여행 목록에 아직 여행이 없을 때',
    idea: '여행 가방이나 빈 지도',
    size: [200, 200],
    alt: '빈 여행 가방',
    src: null,
  },
  freeTripUsed: {
    title: '무료 여행 다 씀',
    where: '이번 달 무료 여행을 다 써서 유료 상품을 권하는 화면',
    idea: '달력과 비행기',
    size: [200, 200],
    alt: '달력과 비행기',
    src: null,
  },
  editsUsedUp: {
    title: '수정 횟수 다 씀',
    where: '5,900원 상품 50회를 다 쓰고 새 여행(일정 복사)으로 넘어가는 안내',
    idea: '일정 복사 또는 새 여행. 5장으로 줄이면 freeTripUsed 그림을 같이 써도 됨',
    size: [200, 200],
    alt: '일정을 복사해 새 여행을 시작하는 모습',
    src: null,
  },
  error: {
    title: '오류·페이지 없음',
    where: '주소가 틀렸거나 공유 링크가 삭제됐을 때',
    idea: '길 잃은 여행자',
    size: [200, 200],
    alt: '지도를 보며 길을 찾는 여행자',
    src: null,
  },
  shareOg: {
    title: '공유 미리보기',
    where: '카톡 등으로 링크를 보낼 때 뜨는 그림(오픈그래프)',
    idea: '로고와 지도·핀. 글자는 넣지 않음(제목은 코드가 얹음)',
    size: [1200, 630],
    alt: '플래블 공유 미리보기',
    src: null,
  },
} satisfies Record<string, IllustrationItem>;

export type IllustrationId = keyof typeof illustrations;
