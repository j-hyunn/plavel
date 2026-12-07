-- 백업 복원(WBS 1.9) 뒤 번호(identity) 맞추기.
-- 백업을 빈 프로젝트에 넣으면 id는 그대로 들어가지만 번호 생성기는 1에 머물러,
-- 다음 insert가 이미 있는 id와 부딪힙니다. 복원 스크립트가 마지막에 이 함수를 부릅니다.
create or replace function public.sync_identity_sequences()
returns table (table_name text, last_value bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  m bigint;
begin
  for r in
    select c.table_name as t, c.column_name as col
      from information_schema.columns c
     where c.table_schema = 'public' and c.identity_generation is not null
  loop
    execute format('select max(%I) from public.%I', r.col, r.t) into m;
    if m is null then
      perform setval(pg_get_serial_sequence(format('public.%I', r.t), r.col), 1, false);
    else
      perform setval(pg_get_serial_sequence(format('public.%I', r.t), r.col), m, true);
    end if;
    table_name := r.t;
    last_value := m;
    return next;
  end loop;
end;
$$;

revoke all on function public.sync_identity_sequences() from public, anon, authenticated;
grant execute on function public.sync_identity_sequences() to service_role;
