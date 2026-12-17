-- 유튜브 API 값 30일 규칙(WBS 4.6b, ENG-111, YouTube 개발자 정책 III.E.4)
--   API로 받은 값(제목·채널·썸네일 주소)은 30일 넘게 두지 않는다. 매일 예약 작업(/api/cron/refresh-videos)이
--   받은 지 25일 넘은 영상을 videos.list로 다시 받고, 비공개·삭제된 영상은 지운다(video_places도 같이 지워짐).
--   조회수·좋아요 수(통계)는 쓰는 곳이 없어 저장하지 않는다. 배포 전 수집 코드가 아직 이 열에 쓰므로
--   열은 남기고 값만 비운다(새 코드는 쓰지 않음, 지금 적용해도 기존 코드가 깨지지 않음).

update public.videos set view_count = null, like_count = null where view_count is not null or like_count is not null;
comment on column public.videos.view_count is '쓰지 않음(2026-12-17, 정책 III.E.4). 항상 비어 있음';
comment on column public.videos.like_count is '쓰지 않음(2026-12-17, 정책 III.E.4). 항상 비어 있음';

-- API 값을 마지막으로 받은 때. 기본값이 있어 배포 전 수집 코드가 넣는 영상도 대상이 됨.
-- 사용자가 대화에 붙여 넣은 영상(유튜브 API를 안 부름)은 코드가 null로 넣음
alter table public.videos add column api_fetched_at timestamptz default now();
update public.videos set api_fetched_at = null;
update public.videos set api_fetched_at = created_at where search_id is not null or channel_id is not null;
create index videos_api_fetched_at_idx on public.videos (api_fetched_at) where api_fetched_at is not null;

comment on column public.videos.api_fetched_at is
  '유튜브 API 값(제목·채널·썸네일)을 받은 때. 25일 지나면 다시 받고, 비공개·삭제된 영상은 지움(정책 III.E.4). 비면 API로 받은 값 없음';
