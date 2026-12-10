import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { announce } from '../../a11y/announce';
import { useScreenReader } from '../../hooks/useAccessibilityFlag';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH, pressOrigin, type PressOrigin } from '../common/hit';

// 화면 읽기 프로그램은 알림을 다 읽고 되돌리기까지 옮겨 가는 데 시간이 든다(WCAG 2.2.1, 웹은 포커스·호버 동안 멈춘다).
const SCREEN_READER_MS = 10_000;

type Props = {
  message: string;
  onUndo: (origin: PressOrigin | null) => void;
  onClose: () => void;
  duration?: number;
  /** false면 message를 스스로 알리지 않는다 — 부모가 초점 이동과 순서를 맞춰 알린다(웹 live와 같다) */
  live?: boolean;
};

/** 완료 뒤 "되돌리기" 알림 — 홈 컨테이너 아래에 뜬다. 웹 UndoToast.jsx와 같은 흐름이다. */
export function UndoToast({ message, onUndo, onClose, duration = 4000, live = true }: Props) {
  const { colors, fonts } = useTheme();
  const { width } = useWindowDimensions();
  const screenReader = useScreenReader();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 부모가 매번 새 콜백을 넘겨도 닫힘 타이머를 다시 세지 않도록 최신 콜백은 ref로 읽는다.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (live) announce(message);
  }, [message, live]);

  const wait = screenReader ? Math.max(duration, SCREEN_READER_MS) : duration;
  useEffect(() => {
    const timer = setTimeout(() => onCloseRef.current(), wait);
    timerRef.current = timer;
    return () => clearTimeout(timer);
  }, [message, wait]);

  function handleUndo(event: GestureResponderEvent) {
    if (timerRef.current) clearTimeout(timerRef.current);
    onUndo(pressOrigin(event));
    onCloseRef.current();
  }

  const ink = { color: colors.bg };
  return (
    <View testID="undo-toast" style={[styles.toast, { backgroundColor: colors.fg, maxWidth: width - 32 }]}>
      <Text numberOfLines={1} style={[styles.message, ink, { fontFamily: fonts.display }]}>{message}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="되돌리기" onPress={handleUndo} style={styles.undo}>
        <Text style={[styles.undoText, ink, { fontFamily: fonts.displayBold }]}>되돌리기</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // 높이는 되돌리기 버튼 자신의 48dp가 정한다(hitSlop은 부모 밖에서 먹지 않는다).
  toast: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 14,
    paddingHorizontal: 14,
  },
  message: { flexShrink: 1, fontSize: 13, lineHeight: 19, paddingVertical: 8 },
  undo: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, justifyContent: 'center', alignItems: 'center' },
  undoText: { fontSize: 13, lineHeight: 19, textDecorationLine: 'underline' },
});
