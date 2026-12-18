-- 장소 설명(고른 이유·하는 것·팁)
--   Gemini가 영상에서 장소마다 note(한 것·먹은 것과 반응)를 꼭 쓰고, 웨이팅·예약·시간대 같은 실용 정보는 tip에 따로 적는다.
--   일정 AI는 이 메모·팁만 근거로 장소 설명(does·why·tip)을 쓴다(지어낸 메뉴·팁 0).
--   이미 읽은 영상은 status를 pending으로 되돌리면 새 프롬프트로 다시 읽는다(서울·부산·제주 먼저).

alter table public.video_places add column tip text;

comment on column public.video_places.note is '출연자가 그곳에서 한 것·먹은 것과 반응(Gemini, 한국어 40자 안팎)';
comment on column public.video_places.tip is '영상에서 말한 웨이팅·예약·추천 시간대·결제 같은 실용 정보. 없으면 null';
