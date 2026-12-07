-- 영상 속 장소 연결(WBS 2.6), 영업시간 확인 기록(2.4), 환율(2.9)

-- ─────────────────────────────────────────────────────────────
-- 영상 속 장소 → 카카오·구글 장소 연결 상태
--   pending: 아직 안 해 봄 · matched: 연결됨(place_id) · unmatched: 찾아봤지만 못 찾음(match_note에 이유)
-- ─────────────────────────────────────────────────────────────
alter table public.video_places
  add column match_status text not null default 'pending'
    check (match_status in ('pending', 'matched', 'unmatched')),
  add column match_provider text check (match_provider in ('kakao', 'google')),
  add column match_score real,
  add column match_note text,
  add column match_attempts int not null default 0,
  add column match_tried_at timestamptz;

create index video_places_match_status_idx on public.video_places (match_status, id);
create index video_places_match_tried_idx on public.video_places (match_tried_at) where match_tried_at is not null;

comment on column public.video_places.match_status is 'pending 대기 · matched 연결됨 · unmatched 못 찾음(사람이 볼 목록)';

-- 연결 못 한 장소만 모아 보는 목록(완료 기준: "연결 못 한 장소만 따로 표시")
create view public.unmatched_video_places
with (security_invoker = true) as
select vp.id, v.city, vp.name_ko, vp.name_local, vp.category, vp.match_note, vp.match_score,
       vp.video_id, 'https://youtu.be/' || vp.video_id ||
         case when vp.timestamp_seconds is not null then '?t=' || vp.timestamp_seconds else '' end as video_url,
       vp.match_tried_at
  from public.video_places vp
  join public.videos v on v.id = vp.video_id
 where vp.match_status = 'unmatched'
 order by v.city, vp.name_ko;
comment on view public.unmatched_video_places is '연결 못 한 영상 속 장소. Supabase 표 편집기에서 확인';

revoke all on public.unmatched_video_places from anon, authenticated;
grant select on public.unmatched_video_places to service_role;

-- ─────────────────────────────────────────────────────────────
-- 장소: 영업시간을 마지막으로 확인한 때(TourAPI 하루 호출 수 세기·30일마다 다시 확인)
-- ─────────────────────────────────────────────────────────────
alter table public.places add column hours_checked_at timestamptz;
create index places_hours_checked_idx on public.places (hours_checked_at) where hours_checked_at is not null;

-- 구글 약관: 장소 ID 외 내용은 오래 저장하지 않음(좌표는 30일까지). 30일 지난 구글 좌표는 비웁니다.
create or replace function public.expire_google_place_cache()
returns int
language sql
security definer
set search_path = ''
as $$
  with cleared as (
    update public.places
       set lat = null, lng = null
     where provider = 'google' and lat is not null and fetched_at < now() - interval '30 days'
    returning 1
  )
  select count(*)::int from cleared;
$$;
revoke all on function public.expire_google_place_cache() from public, anon, authenticated;
grant execute on function public.expire_google_place_cache() to service_role;

-- ─────────────────────────────────────────────────────────────
-- 환율(한국수출입은행, 하루 1회). 1단위 외화 = rate_krw 원 (JPY·IDR 등 100단위 통화도 1단위로 바꿔 저장)
-- ─────────────────────────────────────────────────────────────
create table public.exchange_rates (
  date date not null,
  currency text not null,
  rate_krw numeric(14, 6) not null check (rate_krw > 0),
  name text,
  fetched_at timestamptz not null default now(),
  primary key (date, currency)
);
comment on table public.exchange_rates is '매일 환율(원화 환산). 서버만 씀';

alter table public.exchange_rates enable row level security;
revoke all on public.exchange_rates from anon, authenticated;
grant all on public.exchange_rates to service_role;

-- ─────────────────────────────────────────────────────────────
-- 외부 API 하루 호출 수(한국 시간 날짜별). 무료 한도 안에서 멈추려고 셉니다.
--   예: google_text_search(월 5천 회 무료 → 하루 150회), tour_api(개발 계정 하루 1,000회), kakao_local
-- ─────────────────────────────────────────────────────────────
create table public.api_usage (
  day date not null default (now() at time zone 'Asia/Seoul')::date,
  api text not null,
  calls int not null default 0,
  primary key (day, api)
);
comment on table public.api_usage is '외부 API 하루 호출 수(한국 날짜). 한도 관리용, 서버만 씀';
alter table public.api_usage enable row level security;
revoke all on public.api_usage from anon, authenticated;
grant all on public.api_usage to service_role;

-- 호출 수를 n만큼 올리고 오늘 합계를 돌려줍니다.
create or replace function public.bump_api_usage(p_api text, p_n int default 1)
returns int
language sql
security definer
set search_path = ''
as $$
  insert into public.api_usage as u (day, api, calls)
  values ((now() at time zone 'Asia/Seoul')::date, p_api, p_n)
  on conflict (day, api) do update set calls = u.calls + excluded.calls
  returning u.calls;
$$;
revoke all on function public.bump_api_usage(text, int) from public, anon, authenticated;
grant execute on function public.bump_api_usage(text, int) to service_role;
