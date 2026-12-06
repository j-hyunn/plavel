# Plavel

대화로 여행을 계획하는 AI 웹 서비스. 웹 전용(Next.js 예정), 서버·DB는 Supabase.

## 화면을 만들 때 (디자인 시스템)

- 규칙 문서: `docs/design-system.md`. 화면 작업 전에 먼저 읽는다.
- 컴포넌트는 **shadcn/ui** 바탕이다 (Radix + Tailwind v4, `components.json`, 별칭 `@/` = `src/`).
  - `src/components/ui/`: shadcn 기본 부품(button, badge, card, dialog, tabs, toggle-group, radio-group, sonner, input, input-group, textarea, label, checkbox, skeleton, separator, tooltip, avatar, dropdown-menu, alert). Plavel 모양으로 고쳐 둔 것이라 그대로 쓴다. 새 shadcn 부품을 추가할 땐 hover 바탕 `bg-accent`→`bg-surface-hover`, `bg-secondary`→`bg-muted`로 바꾼다(Plavel의 accent는 코랄, text-secondary는 글자 단계).
  - `src/components/`: 플래블 전용(대화: ChatMessage, ChatInput, ConditionBar, ChipQuestion, GeneratingStatus · 결과: ResultTabs, DayTabs, PlaceCard, TransitLeg, TourSlot, MapPin, Notice, BudgetTable, BookingOption, EditRequestBar, PlaceDetail, BottomSheet, SidePanel · 신고·공유: ReportForm, ShareForm · 계정: KakaoLoginButton, PriceOption, TripCard, ProfileMenu · 기타: CountStepper, EmptyState, Illustration). 모두 `@/components`에서 가져온다.
  - 새 컴포넌트는 같은 폴더에 만들고 `*.stories.tsx`도 함께 추가한다. 훅·이벤트를 쓰면 맨 위에 `'use client'`.
  - 버튼: `variant` default·outline·secondary·ghost·destructive·link, `size` lg(52, 화면당 하나)·default(44)·sm(36, 카드 안)·icon. 아이콘은 children에 넣는다. 링크는 `asChild`.
  - 알림은 sonner: 앱 맨 바깥 `<Toaster />`, 어디서든 `toast('…')`.
- 스타일은 Tailwind v4 + `src/styles/tailwind.css`의 역할 이름만 쓴다: `bg-primary`, `bg-surface`, `text-fg-secondary`, `border-line` 등. Tailwind 기본 색(`blue-500` 등)과 임의 hex 값은 쓰지 않는다. 예외는 카카오 로그인 버튼(`bg-kakao`, 카카오 가이드 색)뿐. 값은 `src/styles/tokens.css`에서 바꾼다.
- 라이트·다크 모두 확인한다. 다크는 `<html data-theme="dark">` 또는 기기 설정.
- 배치 기준 1024px(`lg`): 미만은 모바일 웹 1단 + BottomSheet, 이상은 왼쪽 대화 패널(`w-chat-panel`) + 오른쪽 결과, 장소 상세는 SidePanel.
- 아이콘은 `lucide-react`. 선택 상태는 `strokeWidth={2.5}` + `text-primary`.
- 글꼴은 Pretendard(`pretendard` 패키지의 dynamic subset CSS).

## 명령

- `npm run storybook`: Storybook 로컬 실행 (6006)
- `npm run build-storybook`: 정적 빌드 → `storybook-static/`
- `npm run typecheck`: 타입 검사
