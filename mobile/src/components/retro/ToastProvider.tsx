import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { announce } from '../../a11y/announce';
import { SHELL } from '../../layout/homeMetrics';
import { usePomodoroStripVisible } from '../../pomodoro/useSessionClock';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from '../common/PixelFrame';
import { MIN_TOUCH_TIGHT } from '../common/hit';

type ToastState = { id: number; message: string; sticky: boolean } | null;
type ShowOptions = { sticky?: boolean };
type ToastApi = { show(message: string, options?: ShowOptions): void; error(message: string): void };
const ToastContext = createContext<ToastApi | null>(null);

const TOAST_MS = 2500;

/**
 * 하단 공용 도트 토스트(설계 §4 · parts_v1 기준).
 * 일반 안내는 UndoToast와 같은 fg 바탕 + bg 글자 0px 띠(2.5초 소멸),
 * 오류(sticky)는 card 바탕 + dangerText 계단 테두리 + dangerText 글자 + 0px × 버튼(닫을 때까지 유지).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stripVisible = usePomodoroStripVisible();

  const show = useCallback((message: string, options: ShowOptions = {}) => {
    if (timer.current) clearTimeout(timer.current);
    const sticky = !!options.sticky;
    setToast({ id: Date.now(), message, sticky });
    announce(message);
    if (!sticky) timer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  const error = useCallback((message: string) => show(message, { sticky: true }), [show]);

  const value = useMemo(() => ({ show, error }), [show, error]);

  return (
    <ToastContext.Provider value={value}>
      <View style={{ flex: 1 }}>
        {children}
        {toast && (
          <Animated.View
            key={toast.id}
            entering={FadeInDown.duration(180)}
            exiting={FadeOutDown.duration(160)}
            pointerEvents={toast.sticky ? 'box-none' : 'none'}
            style={[styles.wrap, { bottom: insets.bottom + 84 + (stripVisible ? SHELL.strip : 0) }]}
          >
            {toast.sticky ? (
              <PixelFrame
                testID="toast-error-frame"
                color={colors.dangerText}
                thickness={2}
                drop={{ color: colors.pxLine, height: 6, opacity: 0.25 }}
                style={[styles.errorToast, { backgroundColor: colors.card }]}
              >
                <View accessibilityRole="alert" style={styles.errorInner}>
                  <Text
                    style={[styles.text, styles.errorText, { color: colors.dangerText, fontFamily: fonts.body }]}
                    numberOfLines={3}
                  >
                    {toast.message}
                  </Text>
                  <Pressable
                    onPress={() => setToast(null)}
                    accessibilityRole="button"
                    accessibilityLabel="닫기"
                    style={({ pressed }) => [
                      styles.close,
                      { backgroundColor: pressed ? colors.chip : 'transparent' },
                    ]}
                  >
                    <Text style={[styles.closeGlyph, { color: colors.dangerText, fontFamily: fonts.chrome }]}>×</Text>
                  </Pressable>
                </View>
              </PixelFrame>
            ) : (
              <View
                testID="toast-normal-bar"
                style={[styles.normalToast, { backgroundColor: colors.fg }]}
              >
                <Text
                  style={[styles.text, { color: colors.bg, fontFamily: fonts.display }]}
                  numberOfLines={3}
                >
                  {toast.message}
                </Text>
              </View>
            )}
          </Animated.View>
        )}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast는 ToastProvider 안에서만 사용');
  return ctx;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
  normalToast: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 0,
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxWidth: 420,
  },
  errorToast: {
    borderRadius: 0,
    maxWidth: 420,
  },
  errorInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 16,
    paddingRight: 4,
    paddingVertical: 4,
  },
  text: { fontSize: 13, lineHeight: 19, textAlign: 'center', flexShrink: 1 },
  errorText: { textAlign: 'left', paddingVertical: 6 },
  close: {
    minWidth: MIN_TOUCH_TIGHT,
    minHeight: MIN_TOUCH_TIGHT,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: { fontSize: 16, lineHeight: 18 },
});
