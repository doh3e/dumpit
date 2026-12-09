import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

type Flag = 'reduceMotion' | 'screenReader';

function subscribe(flag: Flag, onChange: (enabled: boolean) => void) {
  return flag === 'reduceMotion'
    ? AccessibilityInfo.addEventListener('reduceMotionChanged', onChange)
    : AccessibilityInfo.addEventListener('screenReaderChanged', onChange);
}

function query(flag: Flag): Promise<boolean> {
  return flag === 'reduceMotion'
    ? AccessibilityInfo.isReduceMotionEnabled()
    : AccessibilityInfo.isScreenReaderEnabled();
}

/** OS 접근성 설정의 현재 값. 첫 조회가 끝나기 전에는 false다. */
function useAccessibilityFlag(flag: Flag): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    let changed = false;
    const sub = subscribe(flag, (next) => {
      changed = true;
      if (active) setEnabled(next);
    });
    query(flag).then((next) => {
      // 늦게 온 첫 조회가 그 사이 바뀐 설정을 덮어쓰지 않는다.
      if (active && !changed) setEnabled(next);
    }).catch(() => {});
    return () => {
      active = false;
      sub.remove();
    };
  }, [flag]);
  return enabled;
}

/** setTimeout 대기를 0으로 줄일지 판단한다. Reanimated 애니메이션은 ReduceMotion.System이 따로 처리한다. */
export const useReduceMotion = () => useAccessibilityFlag('reduceMotion');
export const useScreenReader = () => useAccessibilityFlag('screenReader');
