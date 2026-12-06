'use client';

import type { ComponentProps, ReactElement } from 'react';
import { Toggle } from './ui/toggle-group';

export type ChipProps = Omit<ComponentProps<typeof Toggle>, 'pressed' | 'onPressedChange'> & {
  /** 선택됨 */
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  /** lucide-react 아이콘. 선택되면 선이 굵어집니다 */
  icon?: ReactElement;
};

/** 조건(항공권 있음/아직, 동행, 예산)이나 빠른 답을 고르는 칩 하나. 여러 개를 묶을 땐 ChipQuestion(ToggleGroup). */
export function Chip({ selected = false, onSelectedChange, icon, children, ...rest }: ChipProps) {
  return (
    <Toggle pressed={selected} onPressedChange={onSelectedChange} {...rest}>
      {icon}
      {children}
    </Toggle>
  );
}
