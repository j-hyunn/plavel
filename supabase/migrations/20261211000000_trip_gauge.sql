-- 수정 게이지 (WBS 4.9, docs/service/product/pricing.md "수정 게이지")
-- 수정은 횟수가 아니라 실제로 쓴 원가(원)만큼 줄어듭니다. 상한은 상품·국내/해외로 정해지고 서버만 바꿉니다.
alter table public.trips
  add column gauge_limit_krw numeric(10, 2) check (gauge_limit_krw is null or gauge_limit_krw >= 0),
  add column gauge_used_krw numeric(10, 2) not null default 0 check (gauge_used_krw >= 0);
comment on column public.trips.gauge_limit_krw is '수정 게이지 상한(원). 무료 국내 120·해외 180, 유료 상품은 결제 확인 후 서버가 올림';
comment on column public.trips.gauge_used_krw is '지금까지 수정에 쓴 원가(원). 상한을 넘을 수 있음(마지막 요청은 끝까지 처리)';

-- 사용자가 여행을 만들 때 게이지·상품·수정 횟수를 직접 넣지 못하게: 넣을 수 있는 칸만 허용
revoke insert on public.trips from authenticated;
grant insert (user_id, title, destinations, is_domestic, start_date, end_date, travelers, conditions, status)
  on public.trips to authenticated;

-- AI 호출 기록에 원화 원가(운영 단가 기준)도 남김
alter table public.ai_calls add column cost_krw numeric(10, 2);

-- 게이지 차감: 동시에 두 번 고쳐도 빠짐없이 더해지도록 한 문장으로 더함. 본인 여행일 때만.
create or replace function public.use_trip_gauge(p_trip uuid, p_user uuid, p_cost numeric)
returns table (used_krw numeric, limit_krw numeric)
language sql
security definer
set search_path = ''
as $$
  update public.trips
     set gauge_used_krw = gauge_used_krw + greatest(p_cost, 0)
   where id = p_trip and user_id = p_user
  returning gauge_used_krw, gauge_limit_krw;
$$;
revoke all on function public.use_trip_gauge(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.use_trip_gauge(uuid, uuid, numeric) to service_role;
