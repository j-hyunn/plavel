-- AI 호출 기록과 비용 상한 자리 (WBS 3.6, 결정 15, docs/ai-calls.md)
-- 호출마다 ai_calls에 모델·토큰·원가가 쌓이고, 비용 상한(6.6)은 cost_krw 합계로 판단합니다.
comment on column public.ai_calls.cost_usd is '실제로 부른 모델 단가로 계산한 달러(단가표에 없는 모델이면 null)';
comment on column public.ai_calls.cost_krw is '운영 단가(대화·일정 gpt-6.1-terra, 영상 Gemini) 기준 원화. 게이지·비용 상한이 씀';

create index ai_calls_purpose_created_at_idx on public.ai_calls (purpose, created_at desc);

-- 어느 시각 이후 쓴 원가 합계(원). p_user가 있으면 그 사용자만. 서버(비밀 키)만 부름
create or replace function public.ai_cost_krw(p_since timestamptz, p_user uuid default null)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(cost_krw), 0)
    from public.ai_calls
   where created_at >= p_since
     and (p_user is null or user_id = p_user);
$$;
revoke all on function public.ai_cost_krw(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.ai_cost_krw(timestamptz, uuid) to service_role;
