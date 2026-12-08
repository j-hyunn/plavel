-- 영상 속 장소 연결(WBS 2.6): "제외" 상태 추가
--   skipped: 연결할 대상이 아님. 일반 명칭("숙소", "브런치 카페"), 지점 없는 체인("씨유"),
--            다른 지역 장소(제주 영상 속 김포공항·부산 영상 속 서울역 같은 출발지). 이유는 match_note.
--   unmatched는 "찾아야 하는데 못 찾은 곳"만 남아 사람이 볼 목록(unmatched_video_places)이 됩니다.
alter table public.video_places drop constraint video_places_match_status_check;
alter table public.video_places
  add constraint video_places_match_status_check
    check (match_status in ('pending', 'matched', 'unmatched', 'skipped'));

comment on column public.video_places.match_status is
  'pending 대기 · matched 연결됨 · unmatched 못 찾음(사람이 볼 목록) · skipped 제외(일반 명칭·다른 지역, 이유는 match_note)';
