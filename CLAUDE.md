# Plavel

대화로 여행을 계획하는 AI 웹 서비스. 웹 전용(Next.js 예정), 서버·DB는 Supabase.

## 화면을 만들 때 (디자인 시스템)

- 규칙 문서: `docs/design-system.md`. 화면 작업 전에 먼저 읽는다.
- 컴포넌트는 **shadcn/ui** 바탕이다 (Radix + Tailwind v4, `components.json`, 별칭 `@/` = `src/`).
  - `src/components/ui/`: shadcn 기본 부품(button, badge, card, dialog, sheet(왼쪽 시트), tabs, toggle-group, radio-group, sonner, input, input-group, textarea, label, checkbox, skeleton, separator, tooltip, avatar, dropdown-menu, alert, trace). Plavel 모양으로 고쳐 둔 것이라 그대로 쓴다. 새 shadcn 부품을 추가할 땐 hover 바탕 `bg-accent`→`bg-surface-hover`, `bg-secondary`→`bg-muted`로 바꾼다(Plavel의 accent는 코랄, text-secondary는 글자 단계).
  - `src/components/`: 플래블 전용(대화: ChatMessage, Markdown(AI 답장 마크다운), ChatInput, UsageGauge, ConditionBar, ChipQuestion, Confirmation, Reasoning, ChainOfThought, DaySkeleton · 결과: ResultTabs, DayTabs, PlaceCard, TransitLeg, TourSlot, MapPin, Notice, BudgetTable, BookingOption, BookingSearch(예약 탭 항목), EditRequestBar, PlaceDetail, PlaceChoice(바꿀 곳 한 줄), BottomSheet, SidePanel, PlanCard(대화 속 일정 카드), TripLayout(화면 배치, 공유 보기는 SharedTripLayout), TripMap(지도: 국내 카카오·해외 구글, SDK는 `map-sdk.ts`) · 신고·공유: ReportForm, ShareForm · 계정: KakaoLoginButton, PriceOption, TripCard, ProfileMenu, AppSidebar(왼쪽 사이드바: 새 여행·내 여행) · 기타: CountStepper, EmptyState, Illustration, WeatherIcon, LegalFooter(바닥의 개인정보처리방침·이용약관 링크)). 모두 `@/components`에서 가져온다.
  - 새 컴포넌트는 같은 폴더에 만들고 `*.stories.tsx`도 함께 추가한다. 훅·이벤트를 쓰면 맨 위에 `'use client'`.
  - 버튼: `variant` default·outline·secondary·ghost·destructive·link, `size` lg(52, 화면당 하나)·default(44)·sm(36, 카드 안)·icon. 아이콘은 children에 넣는다. 링크는 `asChild`.
  - 알림은 sonner: 앱 맨 바깥 `<Toaster />`, 어디서든 `toast('…')`.
- 스타일은 Tailwind v4 + `src/styles/tailwind.css`의 역할 이름만 쓴다: `bg-primary`, `bg-surface`, `text-fg-secondary`, `border-line` 등. Tailwind 기본 색(`blue-500` 등)과 임의 hex 값은 쓰지 않는다. 예외는 카카오 로그인 버튼(`bg-kakao`, 카카오 가이드 색)뿐. 값은 `src/styles/tokens.css`에서 바꾼다.
- 라이트·다크 모두 확인한다. 다크는 `<html data-theme="dark">` 또는 기기 설정.
- 로그인 뒤 화면 틀은 `src/screens/AppShell.tsx`: 홈(`/`)이 곧 새 여행 대화(`PlanChat`), 지난 여행은 왼쪽 사이드바(`AppSidebar`)에서 `/plan?trip=<ID>`로 엶. 데스크톱은 왼쪽에 떠 있는 `w-nav` 카드(상단 바 `NavButton`·⌘B로 접고 펼침, 결과 화면이 열리면 잠시 접힘), 모바일은 같은 버튼으로 여는 시트. 로그인 전 홈은 소개·카카오 로그인(`HomeScreen`).
- 배치 기준 `lg`(폭 800 + 높이 480 이상, 펼친 폴더블은 데스크톱, JS는 `src/lib/layout.ts`), `TripLayout`: 평소엔 대화만, 대화 속 일정 카드를 누르면 결과가 오른쪽에서 밀려 나옴. 미만은 결과가 화면 전체(뒤로 가기로 닫힘), 이상은 왼쪽 대화 패널(`w-chat-panel`) + 오른쪽 떠 있는 결과 목록·지도 카드(결과 칸이 52rem보다 좁으면 위 지도 · 아래 목록). 장소 상세는 두 배치 모두 일정 카드 안에서 펼침.
- 결과 지도(4.2)는 `TripMap`: 해외 장소가 있으면 구글 지도(구글 장소는 구글 지도 위에만), 아니면 카카오. 날짜 탭·일정 카드·핀이 같은 날·장소를 봄(`src/app/plan/TripResult.tsx`의 `useTripView`). 동선은 경로 API 선(`PlanLeg.path`, 카카오 점·구글 polyline을 `src/lib/places/polyline.ts`로 풂), 없으면 점선. 경로 선은 DB에 저장하지 않음(`withoutRoutePaths`). 카카오 지도는 localhost를 거절해서 로컬은 `http://dev.plavel.me:3000`.
- 아이콘은 `lucide-react`. 선택 상태는 `strokeWidth={2.5}` + `text-primary`.
- 글꼴은 Pretendard(`pretendard` 패키지의 dynamic subset CSS).

## 앱 구조 (Next.js App Router)

- 화면 `src/app/`, 서버 코드 `src/lib/`(env, supabase 클라이언트, 유튜브 수집, 백업), 세션 갱신 `src/proxy.ts`. 경로 별칭 `@/` = `src/`.
- 장소·경로는 `src/lib/places/`: 공통 형식 `types.ts`(Place·RouteLeg), 국내 카카오 `kakao.ts`, 해외 구글 `google.ts`, 두 장소 사이 이동 `route.ts`(1km 미만은 API 없이 도보 계산, 해외에 대중교통이 없으면 구글 차량 경로를 택시로, 일본은 구글이 대중교통을 안 줘서 추정 시간 + 구글 지도 링크), 영업시간 `tour-api.ts`·`hours.ts`, 영상 속 장소 연결 `find.ts`·`link.ts`. 서울 ↔ 여행지 KTX·고속버스 예상 요금·시간표 `intercity.ts`(값·출처는 `docs/intercity-fares.md`). 날씨 `src/lib/weather/`(국내 기상청 10일, 해외 OpenWeather 무료 5일), 환율 `src/lib/exchange.ts`(ExchangeRate-API 공개 주소, 키 없음, 화면에 출처 링크 `EXCHANGE_ATTRIBUTION`).
- 유튜브 API 값(영상 제목·채널·썸네일)은 정책상 30일 넘게 두지 않는다: `videos.api_fetched_at`이 25일 지나면 `refresh-videos` 예약 작업(`src/lib/collect/refresh.ts`)이 다시 받고 비공개·삭제된 영상은 지움. 조회수·좋아요 수는 저장하지 않음. 사용자가 넣은 영상은 API를 안 불러 대상 아님. 장소 상세에는 출처 영상 링크(그 장면 시각)와 "YouTube" 출처 표시.
- 즉석 유튜브 검색(4.6c, `src/lib/collect/instant.ts`): 수집 도시가 아니고 맞춘 장소가 10곳 미만인 여행지는 뼈대 뒤 `youtube` 차례(오케스트레이터 별도 턴, `TripState.instant`)에서 검색 3개 → 새 영상 최대 8개를 대기열에 넣고 남은 시간 안에 2개까지 Gemini로 읽은 뒤 그 도시 영상 장소를 바로 맞춤(`runLinkStep({ videoIds })`). 같은 여행지는 30일 안에 다시 검색하지 않고(`youtube_searches.source='instant'`), 하루 80번 넘으면 검색 없이 지금처럼 짬. 남은 영상은 수집 작업이 읽음(`collect_cities.active=false` 줄). 장소 연결은 `CITIES`와 `collect_cities` 모두 다룸. AI 기록 목적 `youtube_instant`.
- 구글 장소는 약관상 DB에 장소 ID와 좌표(30일)만 저장하고 이름·평점·영업시간은 필요할 때 다시 받는다. 카카오 경로 결과는 저장하지 않는다.
- 취향 기억(개인화)은 `docs/personalization.md`(표·접근 권한, 마이그레이션 `20261218000100_personalization.sql`, 5.4). 별도 벡터 DB 없이 Supabase 표 + 프롬프트 주입, 벡터 검색이 필요하면 pgvector.
- DB 변경은 `supabase/migrations/`에 새 SQL 파일로 추가하고 `npm run test:db`(PGlite로 접근 규칙 확인)를 통과시킨다.
- 로그인은 카카오 OpenID Connect를 직접 처리하고 ID 토큰을 Supabase `signInWithIdToken`에 넘긴다(`src/lib/kakao.ts`, `/auth/kakao/callback`). Supabase 기본 카카오 로그인은 이메일을 요청해서 쓰지 않는다.
- 환경 변수 목록은 `.env.example`. 키가 없어도 앱은 떠야 한다(그 기능만 꺼짐). 확인 주소 `/api/health`.
- 예약 작업은 `vercel.json`의 `crons`(한국 시간 01~12시 매시 수집, 06시 백업, 12시 반 환율, 13~16시 매시 장소 연결, 17시 유튜브 API 값 다시 받기. 작업은 자기 자신을 다시 부르지 않고 다음 예약 실행이 이어 감). Vercel 함수 리전은 icn1(서울).
- 개인정보처리방침·이용약관은 `/privacy`·`/terms`, 영문판 `/en/privacy`·`/en/terms`(유튜브 심사용, 다르면 한국어판 우선)(`src/app/(legal)/`, 로그인 없이 열림, 운영자 이름·연락처는 `operator.ts` 한곳). 수집 항목·위탁 업체·환불 규칙이 바뀌면 한국어·영문을 같이 고친다. 유튜브 정책 문구(YouTube API Services 안내, Google 개인정보처리방침·YouTube 서비스 약관 링크)는 지우지 않는다. 지금은 임시 게시(4.6a)이고 전문가 확인(7.4) 뒤 7.6에서 바꿔 게시.
- 설정 순서와 사람이 할 일: `docs/setup.md`.
- AI 에이전트는 `src/lib/agent/`. 조건 이해와 칩 질문(`conditions.ts`·`questions.ts`·`extract.ts`, 규칙 `docs/conditions.md`): AI는 문장에서 값만 뽑고 무엇을 물을지·날짜 보정·기본값은 코드가 정한다. 대화 화면(홈 `/`·`/plan?trip=`)은 `POST /api/agent/turn` 하나만 부름(요청·응답 타입 `src/lib/types/agent.ts`). 단계별 API(`/api/agent/conditions`·`skeleton`·`plan`·`plan/revise`)는 한동안 그대로 둠.
- 날짜별 지역 뼈대(`skeleton.ts`·`skeleton-ai.ts`, 규칙 `docs/skeleton.md`): 날짜·쓸 수 있는 시간·이동일은 코드, 날마다 묶을 지역은 AI. 조건이 다 모이면 확인 카드 없이 바로 짜고, 일정이 나올 때까지 "일정을 짜고 있어요"에 머물며 그 아래에 서버가 흘려 보낸 단계(조건·지역·후보·시간표·검수·예산)를 `ChainOfThought`로 보여 줌(아직 안 온 단계는 대기, 끝나면 일정 답 위에 "N단계로 일정을 짰어요"로 접혀 남음. `PlanChat`의 `follow`·`chainSteps`, 3.11 스트리밍). API `POST /api/agent/skeleton`. AI JSON 호출은 공통 `llm.ts`.
- 일정 생성(`candidates.ts`·`plan.ts`·`plan-ai.ts`, 규칙 `docs/plan.md`): 장소 후보는 코드가 유튜브 DB·카카오·구글에서 모으고 AI는 후보 번호로만 고름(없는 번호는 버림 → 지어낸 장소 0). 순서·시각은 AI, 이동 구간·시간표·영업시간 표시는 코드(첫·마지막 장소 앞뒤 공항·역·숙소 구간 `findAnchors`·`dayAnchors`, 공항까지 이동만큼 일정을 당김). API `POST /api/agent/plan`, 화면은 결과 패널의 `PlanResult`(`TripResult`, 4.3 일정 탭: 날짜 탭·장소 카드·이동 구간·지도·날씨(`plan.weather`, 일정 만들 때 `planWeather`로 받음, 비·눈 날은 "실내로 바꾸기" → 대화 수정), 첫 카드 위·마지막 카드 아래 공항·역·숙소 줄과 첫 해외여행 안내 `AnchorRow`). 일정이 나온 뒤 입력창의 말은 고칠 날만 다시 짬(`plan-revise.ts`, `POST /api/agent/plan/revise`, 날짜·인원 등 틀이 바뀌면 처음부터). 수정 게이지(4.9): 바뀐 날이 있을 때만 쓴 원가(운영 단가)만큼 `trips.gauge_used_krw`에서 줄이고 여러 날이면 먼저 확인(`src/lib/billing/gauge.ts`·`trip-gauge.ts`, 0이어도 결제 6.x 전까지 막지 않음). 대화에 붙여 넣은 유튜브 링크는 영상 속 장소를 실제 장소와 맞춰 후보 맨 앞에 넣음(`youtube-link.ts`·`user-video.ts`, 읽은 영상은 `videos`에 저장, 공용 후보엔 안 섞음).
- 코드 검증(3.5·3.7, 규칙 `docs/plan.md` "코드 검증"): `validate.ts`(영업시간 밖·한 구간 60분·하루 이동 합계 2시간/아이·부모님 1시간 30분·덜 걷는 일정 도보 15분·낮잠 시간·아이 동반 하루 장소 수·먹는 곳 상한(식당 3·카페 2, 3곳 연속 금지)·같은 메뉴는 여행에 한 번·야시장·야경·바는 17시 뒤·빈 날, 숙소에서 먼 날은 알림만) → 문제가 난 날만 AI로 1번 다시 짬 → 그래도 남으면 코드가 고침(`plan-check.ts`, 생성·수정 둘 다): 영업시간 충돌·무리한 이동·장소 수·먹는 곳 초과는 뺌(꼭 갈 곳·요청한 곳·대표 장소 제외, 영업시간 밖인데 빼면 빈 날이 되면 그 시각에 여는 가까운 곳으로 바꿈), 같은 메뉴는 가까운 다른 메뉴 식당으로 바꿈, 낮의 밤 장소는 저녁으로 옮김, 90분 넘는 빈 시간은 가까운 후보로 채움, 틀린 "근처" 설명·자리표시 글은 코드가 고침. 예산은 다시 짜지 않고 1인 추정 + 넘으면 줄일 방법(`budget.ts`, 결과의 예산 탭 `BudgetResult`(4.4)에서 항공·숙소·KTX 실제 가격(일행 합계)을 넣으면 `POST /api/agent/budget`으로 다시 셈, 넣은 값은 `budget.override`로 수정 뒤에도 이어짐, 해외 식당은 구글 `priceRange`, 국내 입장료는 TourAPI(`fee.ts`), 나머지는 표·택시 요금 `docs/budget.md`, `src/lib/places/taxi.ts`). 국내 렌터카·택시 구간은 카카오모빌리티 자동차 길찾기, 해외 대중교통이 60분 넘거나 차량의 2배 이상이면 택시·그랩(`route.ts`, 하루 1인 예산이 빠듯한 여행(`thriftyTrip`)은 60분 넘을 때만).
- 예약 탭(4.5, 결정 12, 규칙·주소 형식 `docs/booking.md`): 대행·제휴 없이 예약 사이트 검색 결과 링크만. `src/lib/booking/links.ts`의 `tripBooking`이 조건·숙소 지역으로 항공(네이버 항공권·스카이스캐너)·숙소(국내 여기어때·야놀자, 해외 아고다(도시 ID 표)·부킹닷컴)·KTX·고속버스(첫 화면)·투어(마이리얼트립·클룩) 주소를 만들어 `plan.booking`에 넣음(새 일정·수정 때, `/api/agent/turn`은 차례마다 다시 만들어 화면이 보낸 링크는 안 씀). 화면은 `BookingResult`.
- 내 여행 목록과 일정 저장·다시 열기(5.1, 규칙 `docs/plan.md` "일정 저장과 다시 열기"): 로그인한 사람의 새 대화는 첫 차례에 서버가 여행 행을 `draft`로 만들고(`startTrip`, 일정이 나오면 같은 행을 `createTrip`이 ready로), 사이드바(`AppSidebar`)가 `GET /api/trips`(일정 있는 여행 + 대화 중인 draft, 최신순)를 보이고, 누르면 `/plan?trip=<ID>`(ID 없는 `/plan`은 홈으로). 여행 ID가 생기면 `PlanChat`이 바뀔 때마다 `PUT /api/trips/:id`(상태·대화 글, 일정은 planned일 때만)로 저장, 다시 열면 `GET /api/trips/:id`(구글 안 부름). 코드는 `src/lib/trips/`(`saved.ts` 순수·`store.ts` DB). 구글 장소는 저장 전 `toSavedPlan`이 ID·좌표만 남기고, 다시 연 여행의 일정 카드를 처음 열 때(또는 수정 말 전) `POST /api/trips/:id/places`로 상세를 받아 채움(장소당 Enterprise 1회, 비용 줄이기는 Linear ENG-113). 사이드바 줄 메뉴의 "여행 지우기"(대화 화면엔 없음)는 `DELETE /api/trips/:id`(`deleteTrip`: 개인정보처리방침대로 대화·조건·일정을 비우고 archived, 빈 행은 무료 횟수·환불 계산용).
- 공유 링크(5.2, 규칙 `docs/plan.md` "공유 링크"): 여행 화면 "공유" → `POST /api/trips/:id/share`(이미 있으면 같은 주소, `DELETE`로 끄기) → `/t/<12글자>`(`src/app/t/[slug]/`, 로그인 없이 보기 전용, `SharedTripLayout`, noindex). 서버 렌더링이 오픈그래프 제목·설명과 `opengraph-image.tsx` 그림(카톡 미리보기)을 만들고 구글은 부르지 않음. 해외 장소 이름은 화면이 연 뒤 `POST /api/share/:slug/places`로 채움. 앱은 `GET /api/share/:slug`. 대화·조건 전체·취향은 주지 않음. 코드 `src/lib/trips/share.ts`·`store.ts`.
- 내 여행에 담기(5.3, 규칙 `docs/plan.md` "내 여행에 담기"): 공유 화면 "내 여행에 담기" → 로그인했으면 `POST /api/share/:slug/save`(`saveSharedTrip`: 일정·조건·뼈대를 새 여행 행으로 복사, 대화 글·영상은 안 가져옴, 무료 게이지 새로, `trips.copied_from`으로 같은 원본은 한 번만, 본인 여행이면 그 여행) → `/plan?trip=<ID>`. 로그인 안 했으면 로그인 창 → 쿠키(`plavel_save_shared`)에 주소를 적고 카카오 로그인 → `/t/<slug>/save`가 쿠키가 맞을 때만 바로 담아 엶(웹 전용).
- 장소 상세와 "다른 곳으로 바꾸기"(4.8, 규칙 `docs/plan.md`): 일정 카드·지도 핀을 누르면 `PlaceDetailPanel`(모바일·데스크톱 모두 그 일정 카드 안에서 펼침). 바꾸기는 AI·수정 게이지 없이 `POST /api/agent/plan/swap`(`plan-swap.ts`, 에이전트 `swap`): 그 자리 3km 안 같은 종류 후보 → 실제 구간으로 그날 시간표 다시 맞춤 → 검증 통과한 곳만 최대 3곳. 고른 곳은 화면이 `applySwap`(`swap.ts`)으로 넣음.
- AI 호출 기록(3.6, `docs/ai-calls.md`): 모든 AI 호출은 성공·실패 모두 `ai_calls`에 목적·모델·토큰·원가(실제 달러 `cost_usd`, 운영 단가 원화 `cost_krw`)로 남김(`src/lib/billing/ai-log.ts`, 에이전트 API는 `startTurn` → `ctx.spend` → `logSpent(ctx)`, 그 밖은 `logAiCalls`·`logAiFailure`, 단가표 `ai-cost.ts`). 새 AI 호출을 만들면 여기로 기록하고 `AiPurpose`에 목적을 더한다. 비용 상한(결정 15)은 `AI_COST_CAP_*` 환경 변수 자리만 있고(비우면 없음, `cost-cap.ts`·`checkCostCap`) 멈추는 동작은 6.6.
- AI 공급자: 개발(로컬·Vercel 미리보기)은 Claude(`claude-sonnet-5-5`, `extract-claude.ts`), 운영(Vercel production)은 OpenAI. 고르는 곳은 `src/lib/agent/ai.ts`와 `aiProvider()`(`src/lib/env.ts`), `AI_PROVIDER=claude|openai`로 직접 바꾼다. 스키마·프롬프트는 공급자 공통(`extract.ts`).
- 에이전트 하네스(3.8~, 설계 `docs/service/dev/harness.md`): 단계마다 `Agent.run(input, ctx)` 한 모양(`harness.ts`의 `Agent`·`AgentContext`), 역할 7개는 `agents.ts`(길잡이 router=조건 이해·일정 뒤 말 가르기(`router.ts`), 대화 concierge, 지역 설계 area, 장소 수집 scout, 일정 작성 day, 검수 checker, 예산 budget). 새 일정 순서는 `planTrip`(scout → day → checker → budget, 환율·날씨는 동시에), 수정은 `reviseTrip`(지금은 `revisePlan`을 통째로 감쌈). AI 기록·비용 상한 확인·시간 제한(`ctx.deadline`, 기본 90초, 20초 안 남으면 검수의 AI 다시 짜기를 건너뜀)은 ctx 한곳. API는 에이전트만 부른다. 단계 함수는 `plan-ai.ts`의 `gatherPlanCandidates`·`draftPlanDays`·`assemblePlan`. AI 기록 목적은 spend한 때의 `ctx.purpose`(수정은 결과를 보고 edit·edit_scope).
- 서버 오케스트레이터(3.9, `orchestrator.ts`, 실제 연결 `turn-deps.ts`, API `POST /api/agent/turn`): 화면이 상태 `TripState`(조건·물은 질문·뼈대·일정·여행 ID·게이지·영상, 단계 `collecting`→`planning`→`planned`)와 말·칩 답 하나를 보내면 다음 에이전트를 코드로 정함. 한 차례에 한 단계(조건 → 뼈대 → 일정)만 돌고 `continue: true`면 화면이 같은 상태로 `{ continue: true }`를 다시 보냄. 일정이 있으면 길잡이(3.10) AI 1번이 의도(조건·수정·질문)·조건 변경분·고칠 날을 함께 돌려주고 코드가 가름: 틀이 바뀌면 처음부터, 수정은 고칠 날만(범위 호출 없음), 질문은 답만, 예산만 바뀌면 예산만 다시 계산, 일정 뒤 유튜브 링크는 바로 수정, 여러 날 수정 확인은 `confirm`. AI 실패는 남은 시간이 30초 넘으면 1번만 다시, 그래도 실패하면 `kind: failed`로 멈춘 단계에 남고 `continue`로 이어 감(조건 이해 실패만 HTTP 오류). 상태는 화면이 들고 있고, 일정이 나온 뒤엔 화면이 `PUT /api/trips/:id`로 저장(5.1). 테스트는 가짜 에이전트로 `orchestrator.test.ts`.
- 진행 상황 스트리밍(3.11, `turn-stream.ts`): `/api/agent/turn`에 `Accept: application/x-ndjson`이면 한 줄에 이벤트 하나(`TurnEvent`: 에이전트 `step` 시작·끝·실패, 10초마다 `ping`, 마지막 `result`·`error`), 아니면 JSON 하나. 이벤트는 `ctx.trace`(`runAgent`가 남기는 `이름:start|done|failed`)에서 나옴. 화면은 30초 동안 아무 줄도 없거나 결과 없이 끊기면 "연결이 끊겨" + 다시 짜기. 서버는 화면이 끊겨도 끝까지 돌고 기록함. 새 에이전트(취향 기억·예약 링크)는 `runAgent`로 부르고 `TurnStep`과 화면 `STEP_TEXT`에 이름을 더하면 진행 표시에 붙음.
- AI 에이전트(조건 이해·일정 생성·검증)를 만들거나 검수할 땐 고정 시나리오 11개 `docs/test-scenarios.md`로 확인한다(입력·칩 답·기대값은 `src/lib/agent/scenarios.ts`).

## 로직은 서버 API에 둔다 (나중에 앱 출시 대비)

- 지금은 Next.js 웹이지만, 나중에 React Native(Expo) 앱으로 화면만 새로 만들 계획이다. 그때 서버·DB·AI 로직은 그대로 재사용해야 한다.
- 일정 생성, 취향 기억, 예산·비용 계산, 영업시간·이동 검증, 외부 API 호출(OpenAI, Gemini, 카카오, 구글, 유튜브 등), DB 쓰기는 화면 컴포넌트나 Server Action 안에 직접 쓰지 않는다.
- 이런 로직은 `src/lib/` 아래 순수 함수로 만들고, 화면은 `/api/` 아래 Route Handler(JSON 입출력)를 통해서만 부른다. 앱도 같은 주소를 부를 수 있어야 한다.
- 인증은 쿠키에만 기대지 말고 `Authorization: Bearer <Supabase 액세스 토큰>` 헤더도 받도록 한다(앱은 쿠키를 쓰지 않음).
- 화면 컴포넌트에는 보여 주기, 입력 받기, API 부르기만 둔다.
- API 요청·응답 타입은 `src/lib/types` 같은 한곳에 모아 웹과 앱이 같이 쓸 수 있게 한다.
- 예외: 웹 카카오 로그인 시작(`src/app/auth/actions.ts`의 `signInWithKakao`)과 콜백(`/auth/kakao/callback`)은 브라우저가 카카오를 다녀오는 웹 전용 흐름이라 그대로 둔다. 앱은 카카오 SDK로 받은 ID 토큰을 Supabase `signInWithIdToken`에 직접 넘긴다.

## 명령

- `npm run dev`: 앱 로컬 실행 (3000)
- `npm run build`: 앱 빌드
- `npm run test:db`: DB 접근 규칙 테스트
- `npm test`: 장소·경로·영업시간·날씨·환율·조건 질문 규칙 테스트(네트워크 없음)
- `npm run check:conditions`: 시나리오 11개 첫 입력을 실제 AI로 조건 이해 확인(개발은 Claude: `ANTHROPIC_API_KEY` 또는 `ant auth login`, `--ideal`은 AI 없이)
- `npm run check:skeleton`: 시나리오 11개 뼈대와 수정 요청을 실제 AI로 확인(10초 안, 꼭 갈 곳 누락 0)
- `npm run check:plan`: 시나리오 11개 뼈대 → 일정을 실제 AI·카카오·구글·유튜브 DB로 확인(지어낸 장소 0, 꼭 갈 곳 누락 0, 90초 안). 구글 검색을 실제로 씀. `-- D1 O1`로 골라 돌림, `--no-edit` 수정 건너뜀, `--confirm` 여러 날 수정 확인, `--router` 일정 뒤 걸친 말 3개(길잡이 1번으로 가르는지), `--video` 영상 링크 수정, `--swap` 다른 곳으로 바꾸기(식당·카페·관광지 한 곳씩)
- `npm run check:instant`: 수집 안 한 여행지(기본 교토, `--city X`·`--overseas`)로 뼈대 → 즉석 유튜브 → 일정을 실제로 돌려 즉석 영상 장소가 일정에 들어가는지 확인(검색 할당량을 씀)

- `npm run storybook`: Storybook 로컬 실행 (6006)
- `npm run build-storybook`: 정적 빌드 → `storybook-static/`
- `npm run typecheck`: 타입 검사
