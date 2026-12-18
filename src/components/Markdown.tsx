import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';

/**
 * AI 답장용 마크다운(소제목·목록·굵게·표·링크). HTML은 그리지 않습니다(react-markdown 기본).
 * 일정 답장(composePlanReply)의 "### 이렇게 짠 이유", "### 예산" 표 등을 Plavel 글자 단계로 보여 줍니다.
 */
const parts: Components = {
  h1: ({ children }) => <p className="text-subtitle text-fg">{children}</p>,
  h2: ({ children }) => <p className="text-subtitle text-fg">{children}</p>,
  h3: ({ children }) => <p className="text-body-strong text-fg">{children}</p>,
  p: ({ children }) => <p>{children}</p>,
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-1 pl-5 marker:text-fg-tertiary">{children}</ul>,
  ol: ({ children }) => <ol className="flex list-decimal flex-col gap-1 pl-5 marker:text-fg-tertiary">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-fg">{children}</strong>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-link underline">
      {children}
    </a>
  ),
  // 넓으면 표, 좁으면(모바일·데스크톱 대화 패널, 글 폭 32rem 미만) 줄마다 한 덩어리:
  // 첫 두 칸(날짜·지역, 항목·금액)을 한 줄에, 나머지 칸(이날의 핵심, 어떻게 셈했나)은 그 아래 전체 폭으로
  table: ({ children }) => (
    <div className="@container">
      <div className="overflow-x-auto rounded-md border border-line-subtle">
        <table className="w-full border-collapse text-secondary @max-lg:block">{children}</table>
      </div>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-surface-sunken text-label text-fg-secondary @max-lg:hidden">{children}</thead>,
  tbody: ({ children }) => <tbody className="@max-lg:block">{children}</tbody>,
  tr: ({ children }) => (
    <tr className="@max-lg:grid @max-lg:grid-cols-[auto_1fr] @max-lg:gap-x-2 @max-lg:gap-y-1 @max-lg:px-3 @max-lg:py-2.5 @max-lg:not-first:border-t @max-lg:border-line-subtle">{children}</tr>
  ),
  th: ({ children }) => <th className="px-3 py-2 text-left font-medium whitespace-nowrap">{children}</th>,
  td: ({ children }) => (
    <td className="border-t border-line-subtle px-3 py-2 align-top first:whitespace-nowrap [&:nth-child(2)]:whitespace-nowrap @max-lg:border-0 @max-lg:p-0 @max-lg:first:font-semibold @max-lg:first:text-fg @max-lg:[&:nth-child(2)]:whitespace-normal @max-lg:[&:nth-child(n+3)]:col-span-2 @max-lg:[&:nth-child(n+3)]:text-fg-secondary">
      {children}
    </td>
  ),
};

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3 text-body', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={parts}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
