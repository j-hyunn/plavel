# 유튜브 할당량 상향 신청서 초안 (WBS 4.6)

YouTube Data API 기본 한도(search.list 하루 100번, 그 밖 하루 1만 단위)를 넘기려면 **감사(Audit) 겸 할당량 상향 신청서**를 내야 한다. 신청서: [YouTube API Services - Audit and Quota Extension Form](https://support.google.com/youtube/contact/yt_api_form). 제출은 4.7(제현, 12/28).

- 신청서 답은 영어로 쓴다(검토자가 영어). 아래 영어 문안은 그대로 붙여 넣을 수 있게 썼다.
- `〈…〉`는 제출할 때 채울 값이다. 이 저장소는 공개라 연락처·프로젝트 번호는 여기 적지 않는다.
- 근거: [개발자 정책](https://developers.google.com/youtube/terms/developer-policies), [할당량·감사 안내](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits) (2026-12-16 확인).

## 1. 내기 전에 갖출 것

신청서가 공개 주소·개인정보처리방침·화면 캡처를 요구하고, 검토자가 정책 위반을 보면 떨어진다. 지금 코드 기준으로 빠진 것:

| # | 할 일 | 왜 | 지금 | 관련 |
| --- | --- | --- | --- | --- |
| 1 | plavel.me에 개인정보처리방침·이용약관 페이지 게시, 첫 화면 바닥에 링크 | 신청서 필수(주소 + 캡처). 정책 III.A.1·A.2 | /privacy·/terms와 영문판 /en/privacy·/en/terms, 첫 화면 바닥 링크(PR #122, 2026-12-17 병합) | 6.2(PRD-27) 초안을 12/22로 앞당기고 ENG-110에서 임시 게시(2026-12-17 결정), 전문가 확인 뒤 7.6에서 바꿔 게시 |
| 2 | 개인정보처리방침에 유튜브 문구 3개: YouTube API Services를 씀, [Google 개인정보처리방침](https://policies.google.com/privacy) 링크, 이용약관에 [YouTube 서비스 약관](https://www.youtube.com/t/terms) 링크와 "이용자는 이에 동의함" | 정책 III.A.1·A.2 | 한국어·영문 모두 넣음(PR #122) | PRD-27, ENG-110 |
| 3 | 장소 카드·상세에 출처 영상 링크(유튜브 영상 페이지로, 그 장면 시각 `&t=`)와 "YouTube" 출처 표시 | 정책 F.2(출처 표시), PRD "추천 장소마다 출처 영상 링크" | 장소 상세에 "YouTube에서 영상 보기 · m:ss부터"와 "출처: YouTube 여행 영상 N개"(PR #120) | ENG-111 |
| 4 | `videos` 표의 API 값(제목·채널 이름·조회수·좋아요 수·썸네일 주소)을 30일 안에 다시 받거나 지우기 | 정책 III.E.4: API로 받은 값은 30일 넘게 두지 않음(통계는 특히 명시) | 매일 17시 `refresh-videos`가 25일 지난 영상을 다시 받고 사라진 영상은 지움. 조회수·좋아요 수는 저장 안 함(PR #120, 운영 DB 적용 2026-12-17) | ENG-111 |
| 5 | 즉석 검색 만들기(2번) | 신청서에는 실제 있는 기능만 적음 | 수집 안 된 여행지는 뼈대 뒤 검색 3개 → 영상 2개까지 바로 읽고 장소 맞춤, 30일 재사용, 하루 80번 상한(PR #124, 교토로 확인: 일정 18곳 중 7곳이 즉석 영상 출처) | ENG-112 |
| 6 | 제출 직전 첫 화면·대화·결과(영상 출처 링크 보이는 곳)·즉석 검색이 도는 화면·영문 개인정보처리방침(/en/privacy)·약관(/en/terms) 캡처 | 신청서 필수 첨부 | - | 4.7 |

4번 방법: 매일 17시 예약 작업(`src/lib/collect/refresh.ts`)이 `api_fetched_at`이 25일 넘은 영상을 `videos.list`(50개에 1단위)로 다시 받아 값을 고치고, 목록에 없거나 비공개인 영상은 지운다(`video_places`도 같이 지워짐). 2,200개면 하루 약 2~3단위. 조회수·좋아요 수는 쓰는 곳이 없어 저장하지 않는다. 사용자가 넣은 영상은 Data API를 안 불러 대상이 아니다.

정책상 괜찮은 점(신청서에 그대로 적음):

- 영상 파일·자막을 내려받거나 저장하지 않는다(정책 III.E.1). 영상 이해는 Gemini API에 공개 영상 주소를 넘기는 구글 공식 기능이다.
- 유튜브 검색 결과를 다른 출처와 섞어 "유튜브 검색 결과"처럼 보여 주지 않는다(III.C.5). 화면에는 실제 장소(카카오·구글)를 보여 주고, 영상은 그 장소의 출처로만 붙는다.
- 구글 로그인(OAuth)을 쓰지 않고 사용자 유튜브 계정 데이터에 접근하지 않는다. API 키로 공개 영상 검색만 한다.
- 사용자가 대화에 붙여 넣은 영상은 YouTube Data API를 부르지 않는다(Gemini만).
- 앱 이름에 "YouTube"가 들어가지 않는다.

## 2. 얼마를 요청하나

쓰는 곳은 세 군데다. 수집(`src/lib/collect/youtube.ts`·`run.ts`, 한국 시간 01~12시 매시), 다시 받기(`refresh.ts`, 매일 17시), 즉석 검색(`instant.ts`, 일정 만들 때) 모두 있다(2026-12-17 기준). 하루 상한은 `youtube_searches.source`로 수집·즉석을 따로 센다.

| 쓰는 곳 | 메서드 | 지금 | 출시 뒤 예상(월 사용자 1만 명) |
| --- | --- | --- | --- |
| 여행 영상 수집(22개 도시 × 100개 → 도시 50개, 매달 새 영상 보충) | search.list(100단위) + videos.list(1단위) | 하루 최대 20번 = 약 2,020단위 (`MAX_SEARCHES_PER_DAY`) | 하루 100번 = 10,100단위 |
| 즉석 검색: 수집 안 된 여행지를 고르면 그 자리에서 검색 | search.list + videos.list | 하루 최대 80번 = 약 8,080단위 (`INSTANT_SEARCHES_PER_DAY`, 여행지당 3번) | 하루 700번 = 70,700단위 (아래 계산) |
| 30일 규칙 다시 받기(1번 4) | videos.list | 하루 수 단위 | 영상 약 3만 개 ÷ 50 ÷ 25일 ≈ 하루 25단위 |
| 합계 | | 최대 약 10,100(기본 한도 안) | 약 80,800 |

즉석 검색 계산: 월 사용자 1만 명([운영 비용](service/dev/costs.md)의 가장 큰 규모) × 여행 1.5개 = 하루 평균 500개, 연휴 최대 3배 = 하루 1,500개. 그중 수집 안 된 여행지 30% × 여행지마다 검색어 3개(브이로그·맛집·가볼 만한 곳) = 1,350번. 같은 여행지는 검색 결과를 30일 재사용해 절반으로 줄인다 → 하루 약 700번.

**요청안: 하루 100,000단위(search.list 하루 950번)**. 합계 약 8만 단위에 여유 약 25%.

- 더 올릴 수는 있지만, 검토자는 근거 계산을 보고 줄여서 승인하기도 한다. 출시 전이라 실제 사용량이 없으니 위 계산으로 댈 수 있는 만큼이 안전하다.
- 통과 뒤 12개월 안에는 같은 신청서로 증액만 다시 요청할 수 있다. 실제 사용량(6.12 사용량 기록)이 쌓이면 그 숫자로 더 올린다.
- 지금 수집량(하루 20번)은 기본 한도(100번) 안이라 심사가 늦어도 22개 도시 2,200개 수집은 그대로 된다. 즉석 검색은 기본 한도에서는 하루 80번(수집 20번 뺀 몫, `INSTANT_SEARCHES_PER_DAY`)으로 막아 두고, 넘으면 검색 없이 지금처럼 짠다. 통과하면 이 숫자를 올린다.

## 3. 신청서 답 (영어)

### Section 1. Request type

- Compliance audit to request additional quota

### Section 2. Organization and contact

| 칸 | 값 |
| --- | --- |
| Applicant type | Individual (사업자등록 S.1 뒤면 Organization) |
| Full legal name | 〈이름〉 |
| Organization legal name | 〈사업자등록 뒤 상호, 없으면 비움〉 |
| Primary website | https://plavel.me |
| Legal address | 〈주소〉, Republic of Korea |
| Category | Travel |
| Organization size | 1–10 |
| Primary contact | 〈이름〉, 〈이메일〉 |

### Section 3. Business model

**Describe your work related to YouTube**

> Plavel (https://plavel.me) is a Korean web service that turns a short chat about a trip (destination, dates, companions, budget) into a day-by-day travel itinerary with a map, budget estimate and links to booking sites.
>
> Korean travelers rely heavily on YouTube travel vlogs to decide where to go, but watching dozens of videos per trip takes hours. Plavel uses the YouTube Data API to find public travel vlogs for supported destinations (e.g. "도쿄 여행 브이로그"), then uses Google's Gemini API (passing the public video URL, an official Gemini feature) to identify which restaurants, cafes and sights appear in each video. Each place is matched to a real place on Kakao Maps (Korea) or Google Maps (overseas); places that cannot be matched are discarded.
>
> When an itinerary includes such a place, the result screen shows that it appeared in a YouTube video and links to the original video on YouTube at the relevant timestamp, so the creator gets the view. We never download, store or re-host video files, audio or captions, and we never present YouTube search results mixed with other sources.
>
> Our use of the API is read-only and limited to public data: search.list to discover travel vlogs and videos.list to read their title, channel, duration and public status (we skip private, non-embeddable and Shorts videos). Users do not sign in with Google, and we do not access any YouTube account data. API data stored in our database (title, channel name, thumbnail URL, statistics) is refreshed or deleted within 30 days.

**Target audience**: Consumers (Korean independent travelers, mostly 20s–40s)

**Monetization**: Freemium — free trips each month, paid one-time upgrades per trip. No advertising on pages with YouTube content.

**Partner manager**: None

**How did you hear about the API**: Google Developers documentation

### Section 4. API client

| 칸 | 값 |
| --- | --- |
| API client name | Plavel |
| Contains "YouTube"? | No |
| Primary access URL | https://plavel.me |
| Privacy policy URL | https://plavel.me/en/privacy (영문판, 검토자가 영어로 읽음. 한국어판 /privacy는 맨 위 링크로 오감) |
| Terms of Service URL | https://plavel.me/en/terms (영문판, 한국어판은 /terms) |
| Publicly accessible? | Yes (베타 비공개면 No + 데모 계정) |
| Demo account | 로그인이 필요하면 카카오 로그인이라 계정을 줄 수 없음 → 특별 안내에 "Sign-in uses Kakao; please see the screencast in Section 6" 적고 화면 녹화 링크 첨부 |

### Section 5. Use cases and quota

- Number of projects: 1, project number 〈Google Cloud 프로젝트 번호〉
- Use case: Websites and mobile apps
- Do users sign in with Google (OAuth)?: No
- Derived metrics / data storage agreement: 동의하지 않음(조회수 등을 30일 넘게 두지 않음)
- Expected usage: 1,000–10,000 requests per day (호출 수 기준. 950 검색 + 같은 수의 videos.list + 다시 받기)
- Endpoints: search.list, videos.list
- Total quota requested: 100,000 units/day (search.list 950/day)
- Screenshots: 1번 6행의 캡처

**Justification**

> Plavel pre-processes travel vlogs for popular destinations and searches YouTube on demand for the rest, so that an itinerary is ready in about a minute. Each search.list call (100 units) returns up to 50 videos, followed by one videos.list call (1 unit) to check duration and public status.
>
> - Content collection (scheduled): we support 22 destinations today (8 in Korea, 14 overseas) with 100 processed videos each, and plan to grow to about 50 destinations and add recent videos every month so recommendations stay current (closed restaurants, new spots). About 100 search.list calls per day (≈10,100 units).
> - On-demand search (user-initiated): when a user plans a trip to a destination we have not pre-processed, we run up to 3 searches (vlog, food, sights) for that destination. Results are reused for 30 days, so each destination is searched at most once a month. At our 12-month target of 10,000 monthly users (≈500 trips per day, up to 1,500 on holiday peaks, about 30% to non-covered destinations), this is about 700 search.list calls per day (≈70,700 units).
> - Compliance refresh: stored video metadata is refreshed with videos.list within 30 days (about 25 units per day).
>
> Total expected usage is about 81,000 units per day. The default limit of 100 search.list calls per day covers only the scheduled collection and would block on-demand search for most users. We request 100,000 units per day (950 search.list calls) for the above with a 25% margin for holiday peaks. Daily caps are enforced in code for both jobs, and every API call is logged so usage stays predictable. We will apply again with real usage data if we grow beyond this.

### Section 6. Other supporting materials

- 화면 녹화(2분 안): 첫 화면 → 대화로 조건 입력 → (수집 안 된 여행지면 "유튜브 영상을 찾아 읽는 중" 단계) → 일정 결과 → 장소 카드의 영상 출처 링크 눌러 유튜브로 이동 → 바닥의 개인정보처리방침·약관 링크. 유튜브 미등록 영상으로 올려 링크 첨부.

## 4. 낸 뒤

- 회신은 신청서에 적은 이메일로 온다. 안내 페이지에 검토 기간은 없음("as soon as possible"). 몇 주 걸린다고 보고 일정을 잡는다.
- 떨어지면 [이의 신청서](https://support.google.com/youtube/contact/yt_api_appeals)로 고친 점을 적어 다시 낸다.
- 통과 뒤 12개월 안에 더 필요하면 같은 신청서로 증액만 요청한다. 정기 감사가 오면 같은 내용으로 답한다.
- 통과하면 `run.ts`의 `MAX_SEARCHES_PER_DAY`와 `docs/service/dev/platforms.md`·`costs.md`의 한도 숫자를 고친다.
