# Plavel 설정 안내 (1주차)

코드는 키가 없어도 빌드·배포됩니다. 아래를 채우면 기능이 하나씩 켜집니다. 지금 상태는 배포 주소 뒤에 `/api/health`를 붙여 보면 알 수 있어요.

## 1. Supabase (DB·로그인)

1. 프로젝트: `Plavel`(ref `jmgiivwjskxvrbqdcobg`), 서울 리전(ap-northeast-2), 무료 플랜.
2. 표 만들기: `supabase/migrations/` 안의 SQL을 이름 순서대로 적용(2026-12-06 Claude가 적용 완료). 새 SQL 파일이 생기면 같은 방법으로 적용.
3. Project Settings > API Keys에서 값 3개를 Vercel 환경 변수로:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - Publishable key(`sb_publishable_…`) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - Secret key(`sb_secret_…`) → `SUPABASE_SECRET_KEY` (서버 전용, 남에게 보이지 않게)
4. Authentication > URL Configuration
   - Site URL: `https://plavel.me`

## 2. 카카오 로그인

이메일을 받지 않으려고 Supabase 기본 카카오 로그인 대신 카카오 OpenID Connect로 직접 로그인하고, 받은 ID 토큰을 Supabase에 넘깁니다(`signInWithIdToken`). Supabase 기본 방식은 이메일을 항상 요청해서 이메일 동의 항목을 끄면 KOE205 오류가 납니다.

1. [Kakao Developers](https://developers.kakao.com) > 내 애플리케이션 > 앱 만들기(이름 Plavel).
2. 앱 설정 > 플랫폼 키 > REST API 키 클릭
   - 카카오 로그인 Redirect URI(정확히 일치해야 함, 최대 10개):
     - `https://plavel.me/auth/kakao/callback`
     - `http://localhost:3000/auth/kakao/callback`
     - `http://dev.plavel.me:3000/auth/kakao/callback` (로컬 개발용. 카카오 지도가 localhost를 받지 않아 로컬은 이 주소로 엽니다)
     - 미리보기 테스트용: `https://plavel-git-<브랜치 주소>-jehyuns-projects-85b35a5d.vercel.app/auth/kakao/callback`
   - 클라이언트 시크릿 코드: 만들고 "사용함"으로
3. 제품 설정 > 카카오 로그인 > 일반: 사용 설정 ON, **OpenID Connect ON**
4. 제품 설정 > 카카오 로그인 > 동의항목: **닉네임**, **프로필 사진**만 "필수 동의". 카카오계정(이메일)은 "사용 안 함". 회원번호는 동의 항목이 아니고 항상 옵니다.
5. 국내 지도(카카오맵 JavaScript SDK): 앱 설정 > 플랫폼 > Web 사이트 도메인에 `https://plavel.me` 등록(2026-12-06 등록 완료). 카카오가 2026-12부터 보안 지침으로 `localhost`·`127.0.0.1`을 받지 않으므로(이미 등록된 것도 순차 삭제), 127.0.0.1을 가리키는 `dev.plavel.me`도 2026-12-08 새 앱에서 "시스템에 예약된 URL 호스트"로 거절됐다. 그래서 로컬에서는 카카오 지도만 안 뜨고(로그인·장소 검색·경로는 됨), 지도 화면은 plavel.me에서 확인한다. 제품 설정에 "카카오맵" 사용 설정이 있으면 ON. 앱 키 > JavaScript 키 → Vercel `NEXT_PUBLIC_KAKAO_JS_KEY`(공개 값). `/api/health`의 `kakaoMap`으로 확인
6. Supabase > Authentication > Sign In / Providers > Kakao
   - Enabled ON, Client ID = REST API 키, Client Secret = 클라이언트 시크릿 코드
   - **Allow users without an email** ON
7. Vercel 환경 변수(secret): `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET`

## 3. Vercel (배포)

1. 프로젝트 `plavel`이 이 저장소에 연결되어 있음. 프레임워크는 `vercel.json`이 Next.js로 지정.
2. Settings > Environment Variables에 `.env.example`의 값을 넣기(Production·Preview 둘 다).
   - `CRON_SECRET`: 긴 무작위 문자열(예: 1Password 생성기 32자)
   - `NEXT_PUBLIC_SITE_URL`: `https://plavel.me`
3. Settings > Domains: `plavel.me` 추가 → 안내하는 DNS 값을 도메인 구입처에 입력(WBS 7.7).
4. 예약 작업은 Production 배포에서만 돕니다(Settings > Cron Jobs에서 확인).

## 4. 유튜브 매일 수집 (WBS 1.8)

1. [Google AI Studio](https://aistudio.google.com) > Get API key → `GEMINI_API_KEY` (무료 등급, 결제 연결 안 함)
2. [Google Cloud 콘솔](https://console.cloud.google.com) > API 및 서비스 > 라이브러리 > **YouTube Data API v3** 사용 설정 > 사용자 인증 정보 > API 키 만들기 → `YOUTUBE_API_KEY`
   - 키 제한: API 제한을 YouTube Data API v3 하나로.
3. 매일 한국 시간 01시부터 12시까지 매시 한 번 실행되어, 한 번에 2~4분씩 읽고 그날 30개를 채우면 멈춥니다. 06시쯤 백업이 Supabase Storage `backups/날짜/`에 저장되고 30일 지난 것은 지워집니다.
4. 결과 확인: Supabase Table Editor > `videos`(상태), `video_places`(뽑은 장소), `ai_calls`(Gemini 호출·토큰·오류).
5. 디스코드 알림(선택): 수집이 끝날 때마다(완료·건너뜀·중단·실패) 읽은 영상·뽑은 장소·실패 건수·한도 도달 여부 요약이 오고, 백업은 실패할 때만 경고가 옵니다.
   - 디스코드 알림 받을 채널 이름 옆 ⚙️(채널 편집) > 연동 > 웹후크 > 새 웹후크 > 웹후크 URL 복사
   - Vercel 환경 변수(secret) `DISCORD_WEBHOOK_URL`에 붙여 넣고 Redeploy. `/api/health`의 `discord`가 `true`면 들어간 것
6. 복원 확인(WBS 1.9): `npm run restore-backup -- 2026-12-10`(미리보기), `--apply`(실제 넣기).

## 5. 해외 지도·장소·경로 (Google Maps Platform, WBS 0.9)

국내는 카카오, 해외는 구글을 씁니다. 유튜브 키를 만든 Google Cloud 프로젝트 `plavel`에서 진행합니다. 키는 두 개로 나눕니다: 브라우저에 보이는 지도 키는 우리 주소에서만 쓰이게 막고, 장소·경로는 서버 키로만 부릅니다.

1. 결제 계정 연결: Google Cloud 콘솔 > 결제 > 결제 계정 연결(없으면 만들기, 카드 등록). 지도 API는 결제 계정이 있어야 켜집니다.
   - 무료 사용량: API(SKU)마다 매달 Essentials 1만 회, Pro 5천 회, Enterprise 1천 회까지 무료. 개발 중엔 이 안에서 끝납니다.
2. 예산 알림: 결제 > 예산 및 알림 > 예산 만들기
   - 범위: 프로젝트 `plavel`, 금액: 월 20,000원, 알림 기준 50%·90%·100%, 결제 관리자에게 이메일.
   - 예산은 알림만 보내고 사용을 멈추지는 않습니다.
3. API 켜기: API 및 서비스 > 라이브러리에서 세 개를 각각 검색해 "사용":
   - **Maps JavaScript API**, **Places API (New)**(이름에 New가 붙은 것), **Routes API**
4. 브라우저용 키: API 및 서비스 > 사용자 인증 정보 > 사용자 인증 정보 만들기 > API 키
   - 이름: `plavel-maps-browser`
   - 애플리케이션 제한: 웹사이트(HTTP 리퍼러) → `https://plavel.me/*`, `http://localhost:3000/*`, `http://dev.plavel.me:3000/*`
   - API 제한: Maps JavaScript API 하나
   - → Vercel `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`(공개 값). 미리보기 주소(*.vercel.app)에선 지도가 안 뜹니다(모든 vercel.app에 열면 남이 키를 쓸 수 있어서).
5. 서버용 키: 같은 방법으로 API 키 하나 더
   - 이름: `plavel-maps-server`
   - 애플리케이션 제한: 없음(Vercel 서버 IP가 고정이 아님)
   - API 제한: Places API (New), Routes API 두 개
   - → Vercel `GOOGLE_MAPS_SERVER_KEY`(Sensitive). 절대 `NEXT_PUBLIC_`으로 넣지 않기.
6. 지도 ID(선택, 고급 마커용): Google Maps Platform > 지도 관리 > 지도 ID 만들기(유형 JavaScript, 벡터) → Vercel `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`.
7. Vercel에 넣은 뒤 Deployments > 최신 Production > Redeploy. `/api/health`의 `googleMaps`·`googleMapsServer`가 `true`면 들어간 것.

## 6. 장소 연결·영업시간·날씨·환율 (2주차, WBS 2.1~2.9)

코드는 `src/lib/places/`(장소·경로), `src/lib/weather/`(날씨), `src/lib/exchange.ts`(환율). 키가 없으면 그 기능만 꺼지고 `/api/health`에 `false`로 보입니다.

1. 카카오맵 API 켜기: [Kakao Developers](https://developers.kakao.com) > 내 애플리케이션 > Plavel > 제품 설정 > **카카오맵** 사용 설정 ON. 장소 검색·대중교통·도보 경로가 로그인과 같은 `KAKAO_REST_API_KEY`로 됩니다(경로는 각 하루 1,000건 무료).
2. TourAPI(국내 영업시간, WBS 0.8): [공공데이터포털](https://www.data.go.kr)에서 "한국관광공사_국문 관광정보 서비스_GW" 활용 신청 → 마이페이지 > 일반 인증키(**Decoding**) → Vercel `TOUR_API_KEY`(secret). 개발 계정은 하루 1,000회라 하루 400곳까지만 확인합니다.
3. 기상청(국내 날씨 10일): 같은 포털에서 "기상청_단기예보 조회서비스"(https://www.data.go.kr/data/15084084/openapi.do)와 "기상청_중기예보 조회서비스" 활용 신청(기상청 API허브 apihub.kma.go.kr가 아님, 키가 따로라 안 맞음). 키는 TourAPI와 같아서 따로 안 넣어도 됩니다(다르면 `KMA_API_KEY`).
4. OpenWeather(해외 날씨 5일, WBS 2.5): [openweathermap.org](https://openweathermap.org) 무료 가입 → My API keys → Vercel `OPENWEATHER_API_KEY`(secret). **카드 등록·One Call 구독은 하지 않습니다**(2026-12-07 결정: 무료 5일 예보만). 새 키는 켜지는 데 몇 시간 걸릴 수 있어요.
5. 환율(WBS 2.9): [ExchangeRate-API 공개 주소](https://www.exchangerate-api.com/docs/free)(`open.er-api.com`, 키 없음, 원화 기준 166개 통화)를 매일 12시 반에 받아 `exchange_rates` 표에 저장합니다. 값은 한국 시간 9시쯤 바뀝니다. 약관상 저장·상업용 환산은 되고 다시 배포는 안 되며, 환율을 쓰는 화면에 "Rates By Exchange Rate API" 링크를 답니다(`EXCHANGE_ATTRIBUTION`, 결과 화면 예산 줄 아래). 2026-12-14에 한국수출입은행에서 바꿨습니다(대만 달러·베트남 동·필리핀 페소가 없어서). Vercel의 `KOREAEXIM_API_KEY`는 지워도 됩니다.
6. 예약 작업(Production만, 모두 한국 시간): 01~12시 매시 수집, 06시 백업, **12시 반 환율**(`/api/cron/exchange-rates`), **13~16시 매시 장소 연결**(`/api/cron/link-places`, 한 번에 최대 40곳, 다 못 하면 다음 시간이 이어 감, `collect_cities`의 즉석 검색 도시도 포함), **17시 유튜브 API 값 다시 받기**(`/api/cron/refresh-videos`, 25일 지난 영상을 다시 받고 비공개·삭제 영상은 지움, 지웠거나 너무 많아 보류하면 디스코드 알림).
7. 장소 연결 결과: 디스코드로 매일 요약이 오고, 못 찾은 장소는 Supabase 표 편집기 > `unmatched_video_places`에서 봅니다. 연결 대상이 아닌 곳("숙소"·"브런치 카페" 같은 일반 명칭, 지점 없는 "스타벅스", 제주 영상 속 김포공항처럼 다른 지역 장소)은 `video_places.match_status = 'skipped'`로 빠지고 이유는 `match_note`에 남습니다. 해외(구글)는 무료 한도 안에서 하루 150회까지만 찾고 나머지는 다음 날 이어 갑니다.
해외 이동 구간은 구글 대중교통 → 3km 안이면 도보 → 그보다 멀면 구글 차량 경로(택시·그랩)로 정합니다. 2026-12-07 확인: 구글 Routes API는 일본(도쿄·오사카·후쿠오카·삿포로·오키나와)과 나트랑에서 대중교통 경로를 주지 않습니다. 나트랑은 차량 경로, 일본은 전철로 다니므로 대중교통 추정 시간(10분 + 시속 25km) + 구글 지도 대중교통 링크로 보여 줍니다. 차량 경로는 교통 반영 없는 기본 등급(Essentials, 월 1만 건 무료)으로 부릅니다. 대중교통이 30분 이상인 구간은 비교용 차량 경로를 한 번 더 불러, 60분을 넘거나 차량의 2배 이상이면 택시·그랩으로 바꿉니다(3.5).
국내 렌터카·택시 여행의 차량 구간은 카카오모빌리티 자동차 길찾기를 씁니다. 같은 `KAKAO_REST_API_KEY`로 따로 켤 것 없이 동작합니다(2026-12-08·12-14 호출 확인, 하루 1만 건 무료).
TourAPI는 영업시간과 함께 관광지 입장료도 읽어(관광지는 호출 1번 더) 국내 일정 하나에 약 10~30회를 씁니다. 개발 계정 하루 1,000회면 국내 일정 약 30~50개까지입니다. 그 뒤엔 영업시간·입장료가 비어 "방문 전 확인"·표값으로 나옵니다.

8. 확인(미리보기·로컬에서만): 배포 미리보기 주소 뒤에 `/api/dev/places-check`(경로 시험), `/api/dev/places-check?sample=30&city=제주`(영상 장소 30개 연결 시험, 저장 안 함).

## 7. 행동 분석 (PostHog, WBS 6.9)

2026-12-11 결정: 사용자 행동 분석은 PostHog가 주력입니다(무료로 매달 이벤트 100만 건·세션 녹화 5천 건, 데이터 1년 보관). 여행 생성·일정 수정·예약 링크 클릭 같은 핵심 이벤트만 Supabase 이벤트 표에도 따로 남깁니다(WBS 6.11). GA4는 광고를 시작할 때 붙입니다. 연동 코드는 WBS 6.10에서 만들고, 그 전까지는 키를 넣어도 아무 일도 하지 않습니다.

1. 가입: [PostHog](https://posthog.com) > Get started(무료) > 데이터 저장 위치는 **US Cloud**. 나중에 바꾸려면 데이터를 옮겨야 해서 처음에 정합니다.
2. 조직 이름 `Plavel`, 프로젝트 이름 `plavel`. 설치 안내 화면은 건너뛰어도 됩니다(Next.js 연동은 Claude가 함).
3. Project settings > General에서 두 값을 복사:
   - **Project API key**(`phc_`로 시작) → Vercel `NEXT_PUBLIC_POSTHOG_KEY`(공개 값, config). 브라우저에 보이는 게 정상인 키입니다.
   - 저장 위치 주소 → Vercel `NEXT_PUBLIC_POSTHOG_HOST`: US는 `https://us.i.posthog.com`, EU를 골랐다면 `https://eu.i.posthog.com`.
   - **Personal API key는 만들지 않습니다**(읽기·관리용 비밀 키라 지금은 필요 없음).
4. 세션 녹화: Project settings > Session replay > 녹화 켜기. 입력창 가리기(Mask all inputs)는 켠 채로 둡니다(카드·연락처가 녹화되지 않게).
5. Authorized URLs(Toolbar·Web analytics): `https://plavel.me`, `http://localhost:3000` 추가.
6. 사용 한도: Billing에서 카드를 등록하지 않으면 무료 한도를 넘어도 과금되지 않고 그달 수집만 멈춥니다. 카드를 등록하게 되면 제품별 월 한도(billing limit)를 꼭 정합니다.
7. Vercel에 넣은 뒤 Redeploy. `/api/health`의 `posthog`가 `true`면 들어간 것.
8. 출시 전(WBS 6.2): 개인정보처리방침에 행동 기록 수집 사실, PostHog(미국 서버) 이용, 보관 기간을 적습니다.

## 8. 결제 (토스페이먼츠 테스트 키, WBS 0.10)

유료 여행(2,400·3,900·5,900원) 결제용입니다. 지금은 테스트 키만 넣고, 결제 개발은 8~9주차, 실제 키 전환은 베타(사업자등록·실결제 계약 뒤)에 합니다. 테스트 키로는 실제 돈이 나가지 않습니다.

1. [토스페이먼츠 개발자센터](https://developers.tosspayments.com) > 회원가입(이메일만, 사업자등록 없이 됨).
2. 개발자센터 > **API 키** 메뉴. 테스트 상점(`tosspayments`가 아니라 내 계정의 테스트 상점)이 골라져 있는지 확인합니다.
3. **API 개별 연동 키**(결제창 연동용) 두 값을 복사:
   - 클라이언트 키(`test_ck_…`) → Vercel `NEXT_PUBLIC_TOSS_CLIENT_KEY`(공개 값, config)
   - 시크릿 키(`test_sk_…`) → Vercel `TOSS_SECRET_KEY`(Sensitive). 절대 `NEXT_PUBLIC_`으로 넣지 않기.
   - 같은 화면의 "결제위젯 연동 키"(`test_gck_…`/`test_gsk_…`)는 지금 쓰지 않습니다. 결제 개발 때 위젯으로 바꾸면 그쪽 한 쌍으로 갈아 끼웁니다(두 키는 반드시 같은 종류끼리).
4. Production·Preview 둘 다 체크하고 Redeploy. 로컬은 `.env.local`에도 같은 값.
5. `/api/health`의 `tossPayments`가 `"test"`면 들어간 것. `"mismatch"`면 키 하나가 빠졌거나, 클라이언트·시크릿이 바뀌었거나, 테스트·실결제 키가 섞인 것입니다.

## 9. 대화·일정 AI (개발은 Claude, 운영은 OpenAI, WBS 3.2)

2026-12-11 결정: 개발 중(로컬·Vercel 미리보기)에는 Claude(`claude-sonnet-5-5`)를 쓰고, 운영(Vercel Production)만 OpenAI(`gpt-6.1-terra`)를 씁니다. 개발 중 AI 비용은 Claude Max에 딸린 API 크레딧으로 냅니다. 어느 쪽으로 가는지는 `/api/health`의 `aiProvider`로 보입니다.

1. 로컬: 터미널에서 `ant auth login`(브라우저로 Claude Console 로그인)을 하면 키 없이 됩니다. 또는 아래 2번 키를 `.env.local`의 `ANTHROPIC_API_KEY`에 넣습니다.
2. [Claude Console](https://platform.claude.com) > API Keys > Create Key → Vercel `ANTHROPIC_API_KEY`(Sensitive), **Preview에만** 체크. 미리보기 배포는 키가 있어야 합니다.
3. Claude Console > Limits에서 작업 공간 월 사용 한도를 겁니다(Max 크레딧 $100 안).
4. OpenAI 키는 운영 배포 전에 Vercel `OPENAI_API_KEY`(Sensitive), **Production에만** 넣습니다. 그 전까지는 비워 둡니다.
5. 공급자를 직접 고르려면 `AI_PROVIDER=claude` 또는 `openai`(예: 출시 전 원가 측정은 로컬에서 `AI_PROVIDER=openai`). 모델은 `ANTHROPIC_CHAT_MODEL`·`OPENAI_CHAT_MODEL`.
6. 확인: `npm run check:conditions`(시나리오 11개 첫 입력을 실제 AI로 읽기). `/api/health`의 `anthropic`이 `true`면 키가 들어간 것.

## 참고

- 하루 개수는 `COLLECT_DAILY_LIMIT`(기본 30)로 바꿉니다. Gemini가 429(한도 초과)를 주면 그날은 멈추고 다음 날 이어 갑니다(WBS 1.10에서 확인).
- 수집 도시 22곳·도시당 목표 100개는 `collect_cities` 표에서 바꿉니다.
