-- 트리거 함수는 API로 부를 일이 없으므로 실행 권한을 거둡니다(Supabase 보안 점검 경고 해소).
revoke execute on function public.handle_auth_user() from public, anon, authenticated;
revoke execute on function public.hide_place_on_reports() from public, anon, authenticated;
