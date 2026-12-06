import type { ReactNode } from 'react';
import { Plane } from 'lucide-react';

/** 내 메시지: 블루 말풍선, 오른쪽 정렬, 최대 폭 78%. */
export function UserMessage({ children }: { children: ReactNode }) {
  return (
    <div className="ml-auto w-fit max-w-[78%] rounded-[20px] rounded-br-md bg-chat-user px-4 py-3 text-body text-chat-user-fg">
      {children}
    </div>
  );
}

/** AI 답: 말풍선 없이 화면 폭 가득. 본문 아래에 장소 카드·일정 요약을 넣습니다. */
export function AiMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 text-body text-chat-ai-fg">
      <div className="flex items-center gap-2 text-caption text-fg-secondary">
        <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary text-white">
          <Plane size={14} strokeWidth={2.5} />
        </span>
        Plavel
      </div>
      {children}
    </div>
  );
}
