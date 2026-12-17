import {
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetScrollViewMethods,
} from '@gorhom/bottom-sheet';
import { forwardRef, useCallback, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeMethods,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetFocus } from '../../a11y/useSheetFocus';
import { useSheetHandle } from '../../hooks/useSheetHandle';
import { useContentFrame } from '../../layout/useContentFrame';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from './hit';

export type PixelSheetProps = {
  title: string;
  titlePrefix?: ReactNode;
  titleSuffix?: ReactNode;
  closeLabel?: string;
  closeDisabled?: boolean;
  /** 닫기 요청 훅 — 넘기면 × 버튼과 안드로이드 뒤로가기가 즉시 dismiss 대신 이 콜백을 호출한다(닫기 경고용) */
  onRequestDismiss?: () => void;
  onDismiss?: () => void;
  onChange?: (index: number) => void;
  snapPoints?: (string | number)[];
  /** dynamic sizing 시 창 높이 대비 최대 비율(예: 0.62) */
  maxHeightRatio?: number;
  enablePanDownToClose?: boolean;
  keyboardBehavior?: 'interactive' | 'extend' | 'fillParent';
  keyboardBlurBehavior?: 'none' | 'restore';
  android_keyboardInputMode?: 'adjustPan' | 'adjustResize';
  contentStyle?: StyleProp<ViewStyle>;
  extraBottomPadding?: number;
  scrollRef?: Ref<BottomSheetScrollViewMethods & NativeMethods>;
  onScrollViewportLayout?: (e: LayoutChangeEvent) => void;
  children: ReactNode;
};

const SHEET_PAD = 16;

/**
 * 공용 도트 바텀시트 프레임(설계 §4 · CalendarSheet 기준).
 * 0px 모서리 · 위쪽 2px pxLine 테두리 · 40×4 도트 손잡이 · 단일 × 닫기 버튼 · TalkBack·뒤로가기 연동.
 */
export const PixelSheet = forwardRef<BottomSheetModal, PixelSheetProps>(
  function PixelSheet(
    {
      title,
      titlePrefix,
      titleSuffix,
      closeLabel,
      closeDisabled = false,
      onRequestDismiss,
      onDismiss,
      onChange,
      snapPoints,
      maxHeightRatio,
      enablePanDownToClose,
      keyboardBehavior,
      keyboardBlurBehavior,
      android_keyboardInputMode,
      contentStyle,
      extraBottomPadding = 0,
      scrollRef,
      onScrollViewportLayout,
      children,
    },
    ref,
  ) {
    const { colors, fonts } = useTheme();
    const insets = useSafeAreaInsets();
    const frame = useContentFrame(SHEET_PAD);
    const { height: windowHeight } = useWindowDimensions();
    const topInset = insets.top + 12;
    const availableHeight = Math.max(0, windowHeight - topInset - insets.bottom - 12);
    const maxDynamicContentSize = maxHeightRatio != null
      ? Math.min(Math.round(windowHeight * maxHeightRatio), availableHeight)
      : availableHeight;

    const sheetRef = useSheetHandle(ref);

    const handleCloseRequest = useCallback(() => {
      if (closeDisabled) return;
      if (onRequestDismiss) onRequestDismiss();
      else sheetRef.current?.dismiss();
    }, [closeDisabled, onRequestDismiss, sheetRef]);

    const { headingRef, onChange: focusOnChange } = useSheetFocus(handleCloseRequest);

    const handleChange = useCallback((index: number) => {
      focusOnChange(index);
      onChange?.(index);
    }, [focusOnChange, onChange]);

    const sizingProps = snapPoints
      ? { snapPoints }
      : { enableDynamicSizing: true, maxDynamicContentSize };

    return (
      <BottomSheetModal
        ref={sheetRef}
        {...sizingProps}
        topInset={topInset}
        enablePanDownToClose={enablePanDownToClose}
        keyboardBehavior={keyboardBehavior}
        keyboardBlurBehavior={keyboardBlurBehavior}
        android_keyboardInputMode={android_keyboardInputMode}
        onDismiss={onDismiss}
        onChange={handleChange}
        backgroundStyle={{
          backgroundColor: colors.card,
          borderRadius: 0,
          borderTopWidth: 2,
          borderTopColor: colors.pxLine,
        }}
        handleIndicatorStyle={{
          backgroundColor: colors.line,
          width: 40,
          height: 4,
          borderRadius: 0,
        }}
      >
        <BottomSheetScrollView
          ref={scrollRef}
          onLayout={onScrollViewportLayout}
          accessibilityViewIsModal
          keyboardShouldPersistTaps="handled"
          // 시트 안쪽은 늘 16(스펙 §6.3) — contentStyle의 padding이 위·좌우를 덮지 못하게 맨 뒤에 둔다
          contentContainerStyle={StyleSheet.flatten([
            styles.body,
            contentStyle,
            frame,
            { paddingTop: SHEET_PAD, paddingBottom: insets.bottom + 24 + extraBottomPadding },
          ])}
        >
          <View style={styles.headingRow}>
            <View style={styles.titleWrap}>
              {titlePrefix}
              <Text
                ref={headingRef}
                accessibilityRole="header"
                style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}
              >
                {title}
                {titleSuffix}
              </Text>
            </View>
            <Pressable
              onPress={closeDisabled ? undefined : handleCloseRequest}
              disabled={closeDisabled}
              accessibilityRole="button"
              accessibilityLabel={closeLabel ?? `${title} 닫기`}
              accessibilityState={{ disabled: closeDisabled }}
              style={({ pressed }) => [
                styles.close,
                { backgroundColor: pressed && !closeDisabled ? colors.chip : 'transparent', opacity: closeDisabled ? 0.45 : 1 },
              ]}
            >
              <Text style={[styles.closeGlyph, { color: colors.fg, fontFamily: fonts.chrome }]}>×</Text>
            </Pressable>
          </View>
          {children}
        </BottomSheetScrollView>
      </BottomSheetModal>
    );
  },
);

const styles = StyleSheet.create({
  body: { gap: 10 },
  headingRow: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 16, lineHeight: 22, flexShrink: 1 },
  close: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  closeGlyph: { fontSize: 18, lineHeight: 20 },
});
