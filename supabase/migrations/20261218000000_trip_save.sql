-- 일정 저장과 다시 열기 (WBS 5.1, docs/plan.md "일정 저장과 다시 열기")
-- plan(이미 있음): 일정. 구글 장소는 약관상 장소 ID·좌표만 남기고 이름·평점·영업시간은 다시 열 때 새로 받습니다.
-- state: 대화 상태(물은 질문·기본값·뼈대·영상). chat: 화면에 보인 대화 글.
-- 세 칸 모두 서버(비밀 키)만 씁니다. 사용자는 본인 여행이면 읽을 수 있습니다(기존 "여행 본인 읽기").
alter table public.trips
  add column state jsonb,
  add column chat jsonb not null default '[]'::jsonb;
comment on column public.trips.state is '대화 상태(TripState에서 일정·여행 ID·게이지를 뺀 것). 서버만 씀';
comment on column public.trips.chat is '화면에 보인 대화 글(말·답·일정 카드 자리). 서버만 씀';

-- 내 여행 목록: 일정이 있는 여행만 최신순
create index trips_user_listed_idx on public.trips (user_id, created_at desc) where plan is not null;
