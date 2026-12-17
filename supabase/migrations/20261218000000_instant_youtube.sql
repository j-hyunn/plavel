-- 즉석 유튜브 검색(WBS 4.6c, ENG-112)
--   수집 도시가 아닌 여행지로 일정을 짤 때 그 자리에서 유튜브를 검색해 영상 속 장소를 후보에 넣는다.
--   하루 검색 상한을 수집(collect, 20번)과 즉석(instant, 80번)으로 따로 센다(기본 한도 search.list 100번).
--   즉석으로 찾은 도시는 collect_cities에 active=false로 넣는다(영상·검색 기록의 외래 키). 수집 목록(collect_city_status)에는 안 나옴.
--   읽지 못한 영상은 pending으로 남아 매일 수집(claim_next_video)이 이어서 읽고, 장소 연결(2.6)이 붙인다.

alter table public.youtube_searches
  add column source text not null default 'collect' check (source in ('collect', 'instant'));
create index youtube_searches_source_city_idx on public.youtube_searches (source, city, created_at desc);

comment on column public.youtube_searches.source is 'collect 매일 수집 · instant 일정 만들 때 즉석 검색(하루 상한을 따로 셈)';
comment on column public.collect_cities.active is 'true 매일 수집 대상(결정 13) · false 즉석 검색으로 생긴 도시(수집 목록에 안 나옴)';
