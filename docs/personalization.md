# 취향 기억(개인화) DB 설계

기획 쪽 설명은 [RAG 설계 문서](https://claude.ai/artifact/7kmtWTnTAMp81r13Bf5mZM)(2026-12-11)에 있다. 이 문서는 그 중 DB 부분만 정리한다. 표는 WBS 5.4에서 만들었다: `supabase/migrations/20261218000100_personalization.sql`, 접근 규칙 시험은 `scripts/test-db.ts`(`npm run test:db`).

## 원칙

- 별도 벡터 DB 없이 Supabase 표에 저장하고, 대화·일정 생성 때 사용자 ID로 전부 읽어 프롬프트에 넣는다(최대 30개, 약 500토큰).
- 취향은 **서버(service_role)만 쓴다.** 사용자는 자기 것을 읽고 지우기만 한다. 브라우저에서 직접 넣으면 분류·길이 검사를 건너뛸 수 있기 때문이다.
- 이번 여행에만 해당하는 조건은 `trips.conditions`에 두고 취향으로 저장하지 않는다.
- 건강·종교·정치 같은 민감정보, 동행인의 이름·나이, 연락처는 저장하지 않는다. "갑각류 알레르기"는 "갑각류 안 먹음"으로만 저장한다.
- 계정을 지우면 취향·행동 기록도 함께 지운다(`on delete cascade`). 공유 링크에는 취향이 나오지 않는다.

## 표와 칸

| 표·칸 | 내용 | 사용자(authenticated) | 서버 |
| --- | --- | --- | --- |
| `user_preferences` (새 표) | 취향 한 줄 = 항목 하나 | 본인 것 읽기·지우기 | 쓰기·고치기 |
| `user_events` (새 표, WBS 6.11과 같은 표) | 행동 기록 | 접근 없음 | 쓰기·읽기, 1년 지나면 삭제(`purge_old_user_events()`, 예약 작업 연결은 6.11) |
| `profiles.personalization_enabled` | 취향 기억 켜기/끄기(기본 켬) | 본인 것 고치기 | 읽기 |
| `profiles.dismissed_pref_keys` | 사용자가 지운 행동 추정 키(다시 만들지 않기 위해) | 없음 | 쓰기·읽기 |
| `trips.prefs_synced_chat_count` | 취향 정리를 끝낸 대화 글 수(`trips.chat` 앞에서부터) | 없음 | 쓰기·읽기 |
| `trips.prefs_off` | 이번 여행만 취향 끄기 | 본인 여행 고치기 | 읽기 |

지금 비어 있는 `profiles.preferences`(jsonb)는 지운다. 항목별로 보여 주고 지우려면 표가 맞다.

### 취향 분류(`category`)

`budget`(예산 감각) · `pace`(일정 속도) · `mobility`(이동) · `food`(음식) · `food_avoid`(안 먹는 음식) · `lodging`(숙소) · `interests`(관심사) · `avoid`(싫어하는 것) · `companions`(동행 습관)

### 출처(`source`)

- `said`: 대화에서 직접 말함, 가입 취향 질문 답. 일정에 그대로 반영.
- `behavior`: 일정에서 같은 카테고리를 다른 여행 2개 이상에서 3번 이상 뺐거나 바꿈. "행동 추정"으로 표시하고 "덜 넣기"로만 쓴다.

## 정한 것(5.4)

- 대화 글은 5.1부터 `trips.chat`(jsonb 배열)에 있고 `trip_messages`는 쓰지 않는다. 그래서 근거 대화는 `user_preferences.trip_id` + `chat_index`(chat 순번, 0부터)로 남기고, 정리 위치는 `trips.prefs_synced_message_id` 대신 `trips.prefs_synced_chat_count`(정리한 글 수)로 둔다. 취향 정리(5.7)는 `chat`의 이 순번 뒤 사용자 말만 읽는다.
- `profiles.preferences`(jsonb)는 지웠다. 사용자가 고칠 수 있는 프로필 칸은 `nickname`·`avatar_url`·`personalization_enabled`.
- `trips`에서 사용자가 고칠 수 있는 칸에 `prefs_off`만 더했다. `prefs_synced_chat_count`는 서버만.
- `user_preferences.key`는 80자까지, `times_seen`은 1 이상. 사용자당 50개 상한은 쓰는 코드(5.7)가 지킨다.
- 백업 목록(`src/lib/backup-tables.ts`)에 두 표를 넣었다.

## `npm run test:db` 시험

- 다른 사용자의 `user_preferences`를 읽지 못한다(0줄).
- 사용자가 `user_preferences`에 직접 insert/update하면 거절된다.
- 본인 취향은 지울 수 있고, 남의 취향은 지워도 0줄이다.
- `user_events`는 authenticated가 읽지도 쓰지도 못한다.
- 프로필을 지우면 두 표의 줄이 같이 사라진다.

## 쓰는 곳

- 취향 정리(WBS 5.7): 일정 생성 시작·수정 요청 끝에 `trips.chat`의 `prefs_synced_chat_count` 이후 사용자 말만 gpt-6-luna에 넣어 추가/고침/취소 목록을 받는다. `ai_calls.purpose = 'preference_sync'`.
- 불러오기(5.8): 대화 시작과 뼈대·생성·수정 프롬프트. `personalization_enabled = false`나 `trips.prefs_off = true`면 넣지 않는다.
- 행동 집계(5.9): 최근 90일 `user_events`의 `place_removed`·`place_swapped`를 카테고리별로 센다. `dismissed_pref_keys`에 있는 키는 만들지 않는다.
- 내 취향 화면(5.10): 목록, 하나 지우기, 전부 지우기, 끄기.

## 벡터 검색

v1에서는 쓰지 않는다. 필요해지면 Supabase pgvector 확장을 켠다(첫 후보: 유튜브 장소를 "조용한 카페"처럼 뜻으로 찾기). 별도 벡터 DB는 쓰지 않는다.
