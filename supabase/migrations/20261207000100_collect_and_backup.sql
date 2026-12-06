-- 유튜브 매일 수집을 돕는 함수와 백업 보관함 (WBS 1.8, 1.9)

-- 다음에 처리할 영상 하나를 잡습니다. 동시에 두 번 돌아도 같은 영상을 잡지 않습니다.
-- 처리 중(processing)으로 30분 넘게 멈춘 영상은 다시 잡습니다.
create or replace function public.claim_next_video(max_attempts int default 3)
returns setof public.videos
language sql
security definer
set search_path = ''
as $$
  update public.videos v
     set status = 'processing', attempts = v.attempts + 1, claimed_at = now(), error = null
   where v.id = (
     select c.id from public.videos c
      where (c.status = 'pending'
             or (c.status = 'processing' and c.claimed_at < now() - interval '30 minutes'))
        and c.attempts < max_attempts
      order by c.created_at, c.id
      limit 1
      for update skip locked
   )
  returning v.*;
$$;

-- 도시별 수집 현황: 목표 대비 모은 영상(완료+대기) 수
create or replace function public.collect_city_status()
returns table (city text, search_query text, target_count int, priority int, done int, queued int)
language sql
stable
security definer
set search_path = ''
as $$
  select c.city, c.search_query, c.target_count, c.priority,
         count(v.id) filter (where v.status = 'done')::int as done,
         count(v.id) filter (where v.status in ('pending', 'processing'))::int as queued
    from public.collect_cities c
    left join public.videos v on v.city = c.city
   where c.active
   group by c.city
   order by c.priority;
$$;

revoke all on function public.claim_next_video(int) from public, anon, authenticated;
revoke all on function public.collect_city_status() from public, anon, authenticated;
grant execute on function public.claim_next_video(int) to service_role;
grant execute on function public.collect_city_status() to service_role;

-- 백업 파일 보관함(비공개). 서버만 씁니다.
insert into storage.buckets (id, name, public)
values ('backups', 'backups', false)
on conflict (id) do nothing;
