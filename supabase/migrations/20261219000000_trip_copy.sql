-- 공유받은 일정을 내 여행에 담기 (WBS 5.3, docs/plan.md "내 여행에 담기")
-- copied_from: 어느 여행(공유 원본)에서 담았는지. 같은 사람이 같은 공유 일정을 두 번 담아도(버튼 두 번·로그인 뒤 새로 고침) 여행이 하나만 생기게 씁니다.
-- 서버(비밀 키)만 씁니다: 사용자가 넣을 수 있는 칸(20261211000000_trip_gauge.sql의 insert 칸 목록)에 넣지 않습니다.
alter table public.trips
  add column copied_from uuid references public.trips (id) on delete set null;
comment on column public.trips.copied_from is '공유 링크로 담은 여행이면 원본 여행 ID. 서버만 씀';

-- 지우지 않은 담은 여행은 사람·원본마다 하나(지운 뒤 다시 담으면 새로 생김)
create unique index trips_user_copied_from_idx on public.trips (user_id, copied_from)
  where copied_from is not null and status <> 'archived';
