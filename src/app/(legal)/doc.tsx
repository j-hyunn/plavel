import type { ReactNode } from 'react';
import Link from 'next/link';

/** 약관 문서용 작은 부품. 글자 단계는 디자인 시스템 그대로. */
/** 제목 + 시행일 + 다른 언어 판 링크(effectiveLabel: 한국어 "시행일", 영어 "Effective") */
export function DocTitle({ title, effective, effectiveLabel = '시행일', other }: { title: string; effective: string; effectiveLabel?: string; other: { href: string; label: string } }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-large-title">{title}</h1>
        <Link href={other.href} className="mt-2 shrink-0 text-label text-link hover:underline">
          {other.label}
        </Link>
      </div>
      <p className="text-secondary text-fg-tertiary">
        {effectiveLabel} {effective}
      </p>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 flex flex-col gap-3">
      <h2 className="text-title">{title}</h2>
      {children}
    </section>
  );
}

export function P({ children }: { children: ReactNode }) {
  return <p className="text-body text-fg-secondary">{children}</p>;
}

export function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body text-fg-secondary">
      {items.map((it, i) => (
        <li key={i}>{it}</li>
      ))}
    </ul>
  );
}

export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[560px] border-collapse text-left text-secondary">
        <thead className="bg-surface-sunken text-fg">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-fg-secondary">
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line align-top">
              {r.map((c, j) => (
                <td key={j} className="px-3 py-2">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function A({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-link underline">
      {children}
    </a>
  );
}
