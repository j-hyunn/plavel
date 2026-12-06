import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * Plavel 글자 단계(text-body, text-title …)를 글자 크기로 알려 줘야
 * text-body 와 text-fg(색)가 서로 지우지 않습니다.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['large-title', 'title', 'subtitle', 'body', 'body-strong', 'label', 'secondary', 'caption', 'numeric'] }],
    },
  },
});

/** 클래스 이름을 합치고, 겹치는 Tailwind 클래스는 뒤엣것을 남깁니다 (shadcn 기본 cn). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
