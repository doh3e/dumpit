import { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo, BackHandler, findNodeHandle, type NativeEventSubscription, type Text } from 'react-native';
import { useSheetA11y } from './SheetA11yContext';

/** onChange(index)를 열림/닫힘 에지로 바꾼다 — 스냅 변경(>=0 반복)은 무시 */
export function openEdge(wasOpen: boolean, index: number): 'open' | 'close' | null {
  if (index >= 0 && !wasOpen) return 'open';
  if (index < 0 && wasOpen) return 'close';
  return null;
}

/**
 * 바텀시트가 열리면(index>=0) 제목으로 TalkBack 포커스를 옮긴다. 닫힘(-1) 시 복귀는 OS가 처리.
 * dismiss를 넘기면 열린 동안 하드웨어 뒤로가기가 화면을 떠나지 않고 시트를 닫는다(gorhom은 뒤로가기를 다루지 않는다).
 */
export function useSheetFocus(dismiss?: () => void) {
  const headingRef = useRef<Text>(null);
  const openRef = useRef(false);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backSub = useRef<NativeEventSubscription | null>(null);
  const dismissRef = useRef(dismiss);
  const { setSheetOpen } = useSheetA11y();

  useEffect(() => {
    dismissRef.current = dismiss;
  }, [dismiss]);

  // 열린 채로 언마운트되면 카운트가 새어 배경이 영영 숨겨진다
  useEffect(() => () => {
    if (focusTimer.current) clearTimeout(focusTimer.current);
    backSub.current?.remove();
    backSub.current = null;
    if (openRef.current) {
      openRef.current = false;
      setSheetOpen(false);
    }
  }, [setSheetOpen]);

  const onChange = useCallback((index: number) => {
    const edge = openEdge(openRef.current, index);
    if (edge === 'close') {
      // 열자마자 닫으면 예약된 포커스가 이미 사라진 제목을 잡는다
      if (focusTimer.current) { clearTimeout(focusTimer.current); focusTimer.current = null; }
      backSub.current?.remove();
      backSub.current = null;
      openRef.current = false;
      setSheetOpen(false);
      return;
    }
    if (edge !== 'open') return;
    openRef.current = true;
    setSheetOpen(true);
    // 뒤로가기 구독은 나중에 붙은 것부터 불린다 — 시트 위에 연 시트(서브태스크 제안)가 먼저 닫힌다
    if (dismissRef.current && !backSub.current) {
      backSub.current = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!dismissRef.current) return false;
        dismissRef.current();
        return true;
      });
    }
    const tag = headingRef.current ? findNodeHandle(headingRef.current) : null;
    if (tag) {
      focusTimer.current = setTimeout(() => {
        focusTimer.current = null;
        AccessibilityInfo.setAccessibilityFocus(tag);
      }, 50);
    }
  }, [setSheetOpen]);

  return { headingRef, onChange };
}
