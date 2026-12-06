# Plavel

대화로 여행을 계획하는 AI 웹 서비스. 웹 전용(Next.js 예정), 서버·DB는 Supabase.

## 화면을 만들 때 (디자인 시스템)

- 규칙 문서: `docs/design-system.md`. 화면 작업 전에 먼저 읽는다.
- 컴포넌트는 `src/components/`에 있는 것을 먼저 쓴다 (기본: Button, Chip, Badge, Notice, Dialog, Toast · 대화: UserMessage/AiMessage, ChatInput, ConditionBar, ChipQuestion, GeneratingStatus · 결과: ResultTabs, DayTabs, PlaceCard, TransitLeg, TourSlot, MapPin, BudgetTable, BookingOption, EditRequestBar, PlaceDetail, BottomSheet, SidePanel · 신고·공유: ReportForm, ShareForm · 계정: KakaoLoginButton, PriceOption, TripCard). 새 컴포넌트가 필요하면 같은 폴더에 만들고 `*.stories.tsx`도 함께 추가한다.
- 스타일은 Tailwind v4 + `src/styles/tailwind.css`의 역할 이름만 쓴다: `bg-primary`, `bg-surface`, `text-fg-secondary`, `border-line` 등. Tailwind 기본 색(`blue-500` 등)과 임의 hex 값은 쓰지 않는다. 예외는 카카오 로그인 버튼(`bg-kakao`, 카카오 가이드 색)뿐. 값은 `src/styles/tokens.css`에서 바꾼다.
- 라이트·다크 모두 확인한다. 다크는 `<html data-theme="dark">` 또는 기기 설정.
- 배치 기준 1024px(`lg`): 미만은 모바일 웹 1단 + BottomSheet, 이상은 왼쪽 대화 패널(`w-chat-panel`) + 오른쪽 결과, 장소 상세는 SidePanel.
- 아이콘은 `lucide-react`. 선택 상태는 `strokeWidth={2.5}` + `text-primary`.
- 글꼴은 Pretendard(`pretendard` 패키지의 dynamic subset CSS).

## 앱 구조 (Next.js App Router)

- 화면 `src/app/`, 서버 코드 `src/lib/`(env, supabase 클라이언트, 유튜브 수집, 백업), 세션 갱신 `src/proxy.ts`. 경로 별칭 `@/` = `src/`.
- DB 변경은 `supabase/migrations/`에 새 SQL 파일로 추가하고 `npm run test:db`(PGlite로 접근 규칙 확인)를 통과시킨다.
- 로그인은 카카오 OpenID Connect를 직접 처리하고 ID 토큰을 Supabase `signInWithIdToken`에 넘긴다(`src/lib/kakao.ts`, `/auth/kakao/callback`). Supabase 기본 카카오 로그인은 이메일을 요청해서 쓰지 않는다.
- 환경 변수 목록은 `.env.example`. 키가 없어도 앱은 떠야 한다(그 기능만 꺼짐). 확인 주소 `/api/health`.
- 예약 작업은 `vercel.json`의 `crons`(매일 03시 수집, 06시 백업, 한국 시간). Vercel 함수 리전은 icn1(서울).
- 설정 순서와 사람이 할 일: `docs/setup.md`.

## 명령

- `npm run dev`: 앱 로컬 실행 (3000)
- `npm run build`: 앱 빌드
- `npm run test:db`: DB 접근 규칙 테스트

- `npm run storybook`: Storybook 로컬 실행 (6006)
- `npm run build-storybook`: 정적 빌드 → `storybook-static/`
- `npm run typecheck`: 타입 검사
