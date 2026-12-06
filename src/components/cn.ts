/** 클래스 이름을 합칩니다. 거짓 값은 건너뜁니다. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
