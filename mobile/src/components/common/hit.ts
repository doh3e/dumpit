import type { GestureResponderEvent, Insets } from 'react-native';

// hitSlop은 부모 경계를 넘지 못한다 — 부모가 48dp보다 작으면 부모를 키운다(RN TouchableWithoutFeedback hitSlop 문서)
export const MIN_TOUCH = 48;
export const MIN_TOUCH_TIGHT = 44;

export function hitSlopFor(
  width: number,
  height: number,
  minWidth = MIN_TOUCH,
  minHeight = MIN_TOUCH,
): Required<Insets> {
  const x = Math.max(0, Math.ceil((minWidth - width) / 2));
  const y = Math.max(0, Math.ceil((minHeight - height) / 2));
  return { top: y, bottom: y, left: x, right: x };
}

export type PressOrigin = { x: number; y: number };

/** 누른 자리의 화면 좌표. 이벤트에 좌표가 없으면 null이다. */
export function pressOrigin(event: GestureResponderEvent | undefined): PressOrigin | null {
  const e = event?.nativeEvent;
  return e && Number.isFinite(e.pageX) && Number.isFinite(e.pageY) ? { x: e.pageX, y: e.pageY } : null;
}
