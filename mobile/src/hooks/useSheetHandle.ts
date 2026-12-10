import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { useImperativeHandle, useRef, type Ref } from 'react';

/**
 * 바텀시트 컴포넌트가 안에서 쓸 시트 ref를 돌려주고, 바깥 ref(객체·콜백 모두)에는 그 시트로 위임하는 고정 핸들을 내준다.
 * gorhom은 렌더마다 새 핸들을 내준다 — 바깥 ref를 시트에 바로 붙이면 콜백 ref가 매번 다시 불리고, 안에서 ref를 RefObject로 가정한 닫기가 콜백 ref에서 깨진다.
 */
export function useSheetHandle(ref: Ref<BottomSheetModal> | undefined) {
  const sheetRef = useRef<BottomSheetModal>(null);
  useImperativeHandle(ref, (): BottomSheetModal => ({
    present: (...args) => sheetRef.current?.present(...args),
    dismiss: (...args) => sheetRef.current?.dismiss(...args),
    snapToIndex: (...args) => sheetRef.current?.snapToIndex(...args),
    snapToPosition: (...args) => sheetRef.current?.snapToPosition(...args),
    expand: (...args) => sheetRef.current?.expand(...args),
    collapse: (...args) => sheetRef.current?.collapse(...args),
    close: (...args) => sheetRef.current?.close(...args),
    forceClose: (...args) => sheetRef.current?.forceClose(...args),
  }), []);
  return sheetRef;
}
