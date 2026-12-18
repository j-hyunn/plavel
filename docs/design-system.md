# Plavel 디자인 시스템

> 미리보기(컴포넌트·라이트/다크): https://claude.ai/artifact/PJoiDUPDyZjpDfAemgV6J6

Plavel은 대화로 여행을 계획하는 AI 웹 서비스입니다. 말로 원하는 걸 이야기하면 지도 동선, 날짜별 일정, 예산표, 예약 링크를 한 번에 만들어 줍니다. 디자인의 인상은 **밝고 경쾌한 여행 설렘**: 선명한 블루, 따뜻한 코랄 포인트, 많이 둥근 모서리, 넉넉한 여백입니다.

서비스는 웹(Next.js)이고, 이 문서의 값은 저장소 `src/styles/tokens.css`의 CSS 변수와 같습니다. 화면 스타일은 역할 토큰(`--primary`, `--text-primary` 등)을 쓰고, 원시 팔레트(`--blue-500` 등)를 직접 쓰지 않습니다.

## 원칙

1. **대화가 주인공.** 내 말은 블루 말풍선, AI 답은 말풍선 없이 화면 폭 가득. 답 안에 장소 카드·일정·지도를 넓게 넣습니다.
2. **블루는 행동, 코랄은 여행의 순간.** 버튼·탭·내 말풍선은 블루(`primary`). 지도 핀·동선·추천 배지는 코랄(`accent`). 코랄을 버튼에 쓰지 않습니다.
3. **출처가 보이게.** AI는 장소를 지어내지 않습니다. 유튜브 영상에서 온 장소는 `영상` 배지와 링크를 붙이고, 영업시간 검증 결과는 상태 배지로 보여줍니다.
4. **둥글고 가볍게.** 버튼·칩은 알약형, 카드·시트는 `radius-xl`(20). 그림자는 연하고 넓게.
5. **라이트·다크 모두.** v1부터 기기 설정(`prefers-color-scheme`)을 따르고, `<html data-theme>`으로 바꿀 수 있습니다. 다크에선 그림자 대신 `surface-raised`로 층을 구분합니다.

## 색

- 메인 `primary` = 로고 블루 `#1A5CFF`. 흰 글자 대비 5.2:1.
- 포인트 `accent` = 선셋 코랄 `#FF7A59`. 흰 글자를 올릴 땐 `accent-strong`(`#EE5D3B`)에 굵은 글자만.
- 회색은 살짝 푸른기가 도는 회색. 글자는 `text-primary` › `text-secondary` › `text-tertiary` 순서로 약해지며, 세 단계 모두 두 테마에서 4.5:1 이상입니다. `text-placeholder`는 입력 힌트 전용입니다.
- 상태: `success`(영업 중), `warning`(곧 마감), `danger`(휴무·오류). 배지 글자는 `*-text` 토큰을 씁니다.
- 지도 '전체 보기'에서만 날짜별 색 `day-1`…`day-7`. 기본 '하루 보기'는 코랄 핀 하나로 통일합니다. 화면에서 핀끼리 겹치면 그 핀들만 원 모양으로 살짝 벌려 번호가 보이게 합니다(`map-spread.ts`, 확대하면 제자리).
- 로고 그라데이션(블루→흰색)은 스플래시에만 아껴 씁니다.

## 글자

Pretendard 한 가족(웹은 `pretendard` 패키지의 dynamic subset으로 필요한 글자만 내려받음), 본문 16 기준의 여유 있는 밀도입니다. Tailwind 클래스는 `text-body`, `text-title`처럼 씁니다. 한글이 단정해 보이도록 자간을 살짝 좁힙니다.

| 단계 | 크기/행간 | 굵기 | 쓰는 곳 |
|---|---|---|---|
| largeTitle | 28/36 | 700 | 화면 대표 제목, 여행 제목 |
| title | 20/28 | 700 | 섹션 제목, 날짜 헤더 |
| subtitle | 18/26 | 600 | 카드·시트 제목 |
| body | 16/24 | 400 | 본문, AI 답, 채팅 |
| bodyStrong | 16/24 | 600 | 강조, 버튼 |
| label | 14/20 | 500 | 칩, 탭 |
| secondary | 14/20 | 400 | 보조 설명, 예산표 |
| caption | 12/16 | 500 | 캡션, 출처, 배지 |

예산표 숫자는 고정폭 숫자(`.text-numeric`, `tabular-nums`)로 맞춥니다. 금액은 어디서나 "35만 원", "69만 2,390원"(`formatWon`)으로 쓰고 `₩`는 쓰지 않습니다.

한글은 어절 단위로 줄을 바꿉니다(`body`에 `word-break: keep-all`, 긴 주소·링크는 `overflow-wrap: anywhere`).

## 간격·모서리·그림자

- 4pt 단위. 화면 좌우 여백 `space-5`(20), 카드 안쪽 `space-4`(16), 섹션 사이 `space-6`(24).
- 모서리: 버튼·칩·입력창 `radius-full`, 카드·바텀시트·모달 `radius-xl`(20), 사진 `radius-lg`(16), 썸네일 `radius-md`(12).
- 그림자: `shadow-sm` 목록 카드, `shadow-md` 지도 위 카드·떠 있는 입력창, `shadow-lg` 바텀시트·모달. 그림자 색은 블루 기운의 남색(`#0B1F4D`).
- 누름 영역은 최소 44×44(`--hit-size`). 대화·일정 본문은 최대 폭 720(`--content-max`).

## 웹 화면 배치

기준점은 1024px(Tailwind `lg`)입니다. 그보다 좁으면 모바일 웹 1단, 넓으면 데스크톱 2단입니다.

- **일정 열기(두 배치 공통)**: 평소엔 대화만 보입니다. 일정이 나오면 대화에 일정 카드(`PlanCard`)가 붙고, 카드를 누르면 결과 화면이 오른쪽에서 밀려 나옵니다(`TripLayout`, 250ms). 고치기 전 일정 카드는 흐리게(지난 일정) 두고 최신 카드만 열립니다.
- **모바일 웹(1024 미만)**: 결과 화면이 화면 전체를 덮어 다른 화면으로 넘어간 것처럼 보이고, 왼쪽 위 화살표나 기기 뒤로 가기로 대화로 돌아옵니다. 결과는 위에 지도, 아래 시트에 일정·예산·예약 탭(지도는 탭이 아니라 늘 보임). 지도에서 장소를 누르면 **바텀시트**가 올라옵니다. 아래에 "AI에게 수정 요청" 바(`EditRequestBar`)가 늘 붙습니다. 태블릿 폭에서도 같은 배치에 본문 최대 폭 720(`max-w-content`).
- **데스크톱(1024 이상)**: 위에 상단 바 64(`h-header`). 결과를 열면 대화가 왼쪽 420(`w-chat-panel`)으로 줄고, 가운데 결과 목록(일정·예산·예약 탭, `w-side-panel`)과 오른쪽 넓은 지도. 지도에서 장소를 누르면 바텀시트 대신 지도 오른쪽 위에 **사이드 패널** 400(`w-side-panel`)이 떠서 열립니다(위·오른쪽 12px 띄움, 네 모서리 `radius-xl`, `shadow-lg`, 높이는 내용만큼이고 지도보다 길면 패널 안에서 스크롤). 지도를 덜 가리려고 위아래로 꽉 채우지 않습니다.
- **공유받은 여행(`/t/…`, `SharedTripLayout`)**: 대화 없이 결과 칸만 늘 펼쳐 둡니다. 배치는 위와 같은 결과 칸(`TripResultPane`: 모바일 위 지도 + 아래 시트, 데스크톱 결과 목록 | 지도)이고, 상단 바는 로고·제목·날짜 줄. 수정 요청 바 자리에는 모바일 "나도 대화로 여행 짜기"(`size="lg"`), 데스크톱은 상단 바 오른쪽 "나도 여행 짜기"(`size="sm"`). 보기 전용이라 수정·바꾸기·가격 넣기 버튼은 없습니다.
- 대화 입력창은 두 배치 모두 대화 영역 아래에 붙어 있습니다.
- 결과 목록 맨 위(결과 탭·날짜 탭)는 스크롤해도 위에 붙어 있습니다(sticky).

## 마우스 올림과 포커스

- 컴포넌트 바탕은 **shadcn/ui**(Radix 접근성 + Tailwind v4). shadcn 색 이름(background, card, muted, border, ring, destructive …)은 `tailwind.css`에서 Plavel 토큰으로 이어 두었고, 겹치는 `accent`(코랄)와 `secondary`(글자 단계)는 Plavel 뜻을 유지합니다.
- 버튼 크기는 쓰는 곳으로 정합니다: **lg 52** 화면당 하나뿐인 주 행동(결제, 화면 맨 아래 꽉 찬 버튼, 카카오 로그인) · **default 44** 기본(대화상자·폼·상단 바) · **sm 36** 카드·패널·안내 안(예약하기, 길찾기, 복사). 글자는 lg 16, md·sm 14 굵게.
- 주 버튼: `primary-hover`. 보조 버튼·칩·목록 행·탭: `surface-hover` 바탕. 누를 수 있는 카드: 그림자 `shadow-sm` → `shadow-md`. 글자 링크: 밑줄.
- 마우스 올림 효과는 마우스가 있는 기기에서만 나타납니다(Tailwind `hover:` 기본 동작). 터치 기기에선 누름 상태(`primary-pressed`)만 씁니다.
- 키보드 포커스는 모든 누를 수 있는 요소에 `focus` 2px 링, 2px 띄움.
- 움직임은 150~250ms, 기기에서 움직임 줄이기를 켜면 0으로.

## Tailwind 이름

| 역할 | Tailwind 클래스 |
|---|---|
| 바탕 | `bg-bg`, `bg-surface`, `bg-surface-raised`, `bg-surface-sunken`, `hover:bg-surface-hover` |
| 글자 색 | `text-fg`, `text-fg-secondary`, `text-fg-tertiary`, `text-link`, `text-on-primary` |
| 선 | `border-line`, `border-line-subtle`, `ring-focus` |
| 브랜드 | `bg-primary hover:bg-primary-hover`, `bg-primary-soft text-primary-soft-fg`, `bg-accent`, `bg-accent-soft text-accent-soft-fg` |
| 상태 | `bg-success-soft text-success-fg`, `…warning…`, `…danger…` |
| 지도 | `bg-map-pin text-map-pin-fg`, `bg-map-pin-selected`, `bg-day-1`…`bg-day-7` |
| 모서리·그림자 | `rounded-xl`(20), `rounded-full`, `shadow-sm/md/lg` |
| 간격 | Tailwind 기본 4px 단위 그대로: `p-4`=16, `px-5`=20 |

Tailwind 기본 색(`blue-500` 등)은 꺼 두었습니다. 정해진 색만 쓰기 위해서입니다.

## 아이콘과 일러스트

- 아이콘은 **Lucide**(`lucide-react`). 선 굵기 2, 기본 24, 버튼 안 20, 배지 안 14. Lucide엔 채움 버전이 없어서 선택 상태는 선 굵기 2.5 + `primary` 색으로 표시합니다. 별(추천)처럼 원래 꽉 찬 모양만 `fill="currentColor"`.
- 자주 쓰는 아이콘: plane, map, calendar, wallet, ticket, map-pin, youtube, footprints, utensils, star, luggage.
- 카카오 로그인 버튼만 카카오 가이드 색(`--kakao-*`, 라이트·다크 같음)을 씁니다. 다른 곳에 노랑을 쓰지 않습니다.
- 로고 그라데이션(`bg-brand-gradient`)은 스플래시에만. AI가 일하는 과정(생각 중·일정 생성 단계)은 `Reasoning`·`ChainOfThought`로 보여 줍니다.
- 일러스트는 **로고 같은 부드러운 3D**: 블루 그라데이션의 말랑한 오브젝트(캐리어, 지도 핀, 비행기 등). 온보딩과 빈 화면에만, v1은 5~6장.

## 말투 (2026-12-06 확정, AI 답변 규칙에도 적용)

짧고 다정하게, 존댓말 해요체. 느낌표는 아껴 씁니다. 숫자와 시간은 구체적으로(“도보 8분”, “1인 2,500엔”). AI가 확인하지 못한 정보는 확인하지 못했다고 말합니다.

## 코드

- `src/styles/tokens.css` 모든 토큰(CSS 변수, 라이트·다크)
- `src/styles/tailwind.css` Tailwind v4 연결(색·모서리·그림자·폭 이름, 글자 단계 클래스). `app/globals.css`에서 이것만 불러옵니다
- `src/theme/palette.ts` 원시 팔레트와 날짜별 색 hex (지도 SDK 등 JS에서 필요할 때)
