import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type KakaoLoginButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  /** full: 폭 가득(로그인 화면) · compact: 내용 폭 */
  width?: 'full' | 'compact';
};

/**
 * 카카오 로그인 버튼. 카카오 디자인 가이드 그대로: 배경 #FEE500, 검정 말풍선 심볼, 글자 85% 검정, 모서리 12px.
 * 라이트·다크 모두 같은 색이며, Plavel 색 규칙의 유일한 예외입니다(값은 tokens.css의 --kakao-*).
 */
export function KakaoLoginButton({ width = 'full', className, type = 'button', ...rest }: KakaoLoginButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'relative inline-flex h-13 cursor-pointer items-center justify-center gap-2 rounded-md bg-kakao px-6 text-body-strong text-kakao-fg',
        'transition-[filter,transform] duration-150 hover:brightness-95 active:scale-[0.98]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        width === 'full' ? 'w-full' : '',
        className,
      )}
      {...rest}
    >
      <svg viewBox="0 0 24 24" aria-hidden className={cn('size-5 text-kakao-symbol', width === 'full' && 'absolute left-5')}>
        <path
          fill="currentColor"
          d="M12 3.2c-5.25 0-9.5 3.32-9.5 7.42 0 2.62 1.74 4.92 4.37 6.24l-.94 3.45c-.08.3.26.54.52.37l4.12-2.73c.47.05.95.08 1.43.08 5.25 0 9.5-3.32 9.5-7.41S17.25 3.2 12 3.2Z"
        />
      </svg>
      카카오 로그인
    </button>
  );
}
