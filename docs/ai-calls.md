# AI 호출 기록과 비용 상한 (WBS 3.6, 결정 15)

AI를 부를 때마다 `ai_calls` 표에 한 줄씩 남깁니다. 비용 상한(6.6)·수정 게이지(4.9)·관리자 대시보드(6.13)가 이 표를 읽습니다.

## 무엇이 쌓이나

| 칸 | 내용 |
| --- | --- |
| `provider`·`model` | anthropic·openai·gemini, 실제로 답한 모델(Claude 대체 모델로 넘어가면 그 모델) |
| `purpose` | `conditions`(조건 이해) · `router`(길잡이: 일정 뒤 말 하나를 가름, 3.10) · `skeleton` · `skeleton_edit` · `plan` · `edit` · `edit_scope`(고칠 범위 판단, 3.10부터 단계 API `plan/revise`와 영상 링크 수정만) · `user_video`(사용자가 넣은 영상) · `youtube_extract`(매일 수집) · `youtube_instant`(수집 안 된 여행지 즉석 검색, 4.6c) · `preference_sync`(5.7) |
| `input_tokens`·`output_tokens`·`duration_ms` | 호출 한 번의 값. 실패한 호출은 토큰을 몰라 비움 |
| `cost_usd` | 실제 모델 단가로 계산한 달러(지금 실제로 내는 돈). 단가표에 없는 모델은 null |
| `cost_krw` | 운영 단가 원화. 대화·뼈대·일정·수정은 개발 중(Claude)에도 gpt-6.1-terra($1/$5), 영상은 Gemini 3.1 Flash-Lite($0.25/$1.5). 1달러 1,320원 |
| `ok`·`error` | 실패한 호출도 한 줄(인증·한도·거절·형식 오류). 오류 글은 1,000자까지 |
| `user_id`·`trip_id`·`video_id` | 누가·어느 여행·어느 영상. 수집은 사용자 없음 |

- 코드: 줄 만들기 `src/lib/billing/ai-cost.ts`(순수 함수, 단가표 `MODEL_USD_PER_M`), 쓰기 `src/lib/billing/ai-log.ts`. 에이전트 API(조건·뼈대·일정·수정)는 차례를 `startTurn`으로 열고, 에이전트가 `ctx.spend`로 모은 호출을 차례 끝에 `logSpent(ctx)` 한 번으로 남깁니다(실패면 `logSpent(ctx, { error })`, 앞서 성공한 호출도 함께). 목적은 `ctx.purpose`(수정은 결과를 보고 `edit`·`edit_scope`로 정함). 에이전트 밖(영상 읽기 등)은 `logAiCalls`·`logAiFailure`·`logAiRows`. 기록이 실패해도 기능은 막지 않습니다.
- 단가가 바뀌거나 새 모델을 쓰면 `MODEL_USD_PER_M`에 더합니다(실제 단가 `docs/service/dev/costs.md`).
- 운영 원가를 terra로 세는 까닭: 개발 중 Claude로 돌려도 게이지·상한이 출시 후와 같은 숫자로 움직이게.

## 비용 상한 설정값 자리

숫자는 출시 직전에 정합니다(7.10). 지금은 자리만 있고, 넘었을 때 생성을 멈추고 알리는 동작은 6.6에서 붙입니다.

| 환경 변수 | 뜻 |
| --- | --- |
| `AI_COST_CAP_DAILY_KRW` | 서비스 전체 하루(한국 시간 0시부터) |
| `AI_COST_CAP_MONTHLY_KRW` | 서비스 전체 한 달(1일부터) |
| `AI_COST_CAP_USER_DAILY_KRW` | 사용자 1명 하루(수정 게이지와 별개의 남용 방지) |

- 비우면 상한 없음. 지금 값은 `/api/health`의 `aiCostCaps`로 확인.
- 확인 자리: 에이전트 차례를 여는 `startTurn`이 `checkCostCap`을 불러 `ctx.capHit`에 둠(걸리면 서버 로그만, 아직 막지 않음).
- 판단: `checkCostCap(userId)`(`ai-log.ts`)가 DB 함수 `ai_cost_krw(since, user)`로 `cost_krw` 합계를 읽어 `costCapHit`(`cost-cap.ts`)에 넘김. 상한이 하나도 없으면 DB를 읽지 않고, DB 오류면 막지 않음.
- 플랫폼 콘솔 한도(Claude Console 작업 공간, OpenAI 월 한도, 구글 예산 알림)는 이것과 별개로 겁니다(`docs/service/dev/platforms.md`).

## 확인 SQL

```sql
-- 오늘(한국 시간) 목적별 호출 수·원가
select purpose, count(*), sum(cost_krw) as krw, sum(cost_usd) as usd, count(*) filter (where not ok) as failed
from ai_calls where created_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
group by purpose order by krw desc nulls last;
```
