import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { forwardRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetFocus } from '../../a11y/useSheetFocus';
import type { PixelCatKey } from '../../assets/pixel/icons.generated';
import { useSheetHandle } from '../../hooks/useSheetHandle';
import { useContentFrame } from '../../layout/useContentFrame';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelGlyph from '../common/PixelGlyph';
import PixelMark from '../common/PixelMark';

export type SelectOption = { key: string; label: string; glyph?: PixelCatKey };

type Props = {
  title: string;
  closeLabel: string;
  options: SelectOption[];
  value: string;
  onSelect: (key: string) => void;
};

/**
 * 결과 편집 칸의 한 줄 선택 칸이 여는 고르기 시트(시안 dump_v1 B3-2 "누르면 시트").
 * 고른 값은 부르는 쪽이 가진다 — 시트 내용은 닫히면 언마운트되므로 여기에 상태를 두지 않는다.
 */
export const SelectSheet = forwardRef<BottomSheetModal, Props>(
  function SelectSheet({ title, closeLabel, options, value, onSelect }, ref) {
    const { colors, fonts } = useTheme();
    const insets = useSafeAreaInsets();
    const frame = useContentFrame(16);
    const { height: windowHeight } = useWindowDimensions();
    const topInset = insets.top + 12;
    const sheetRef = useSheetHandle(ref);
    const { headingRef, onChange } = useSheetFocus(() => sheetRef.current?.dismiss());

    return (
      <BottomSheetModal
        ref={sheetRef}
        enableDynamicSizing
        topInset={topInset}
        maxDynamicContentSize={Math.max(0, windowHeight - topInset - insets.bottom - 12)}
        onChange={onChange}
        backgroundStyle={{ backgroundColor: colors.card, borderRadius: 0, borderTopWidth: 2, borderTopColor: colors.pxLine }}
        handleIndicatorStyle={{ backgroundColor: colors.line, width: 40, height: 4, borderRadius: 0 }}
      >
        {/* 일반 ScrollView는 시트 팬 제스처에 먹혀 스크롤 불가 — 시트 전용 스크롤러.
            하단 인셋 — 고정 paddingBottom만 두면 edge-to-edge에서 마지막 행이 OS 내비 바에 가려진다 */}
        <BottomSheetScrollView
          accessibilityViewIsModal
          contentContainerStyle={StyleSheet.flatten([frame, { paddingBottom: insets.bottom + 24 }])}
        >
          <View style={styles.headingRow}>
            <Text
              ref={headingRef}
              accessibilityRole="header"
              style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}
            >
              {title}
            </Text>
            <Pressable
              onPress={() => sheetRef.current?.dismiss()}
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              style={styles.close}
            >
              {({ pressed }) => (
                <Text style={[styles.closeText, { color: pressed ? colors.fg : colors.sub, fontFamily: fonts.body }]}>닫기</Text>
              )}
            </Pressable>
          </View>
          <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.rows}>
            {options.map((option) => {
              const selected = option.key === value;
              // 고대비에서 accentSoft는 채움색이 된다 — 그 위 글자는 onAccentSoft여야 4.5:1을 넘는다
              const ink = selected ? colors.onAccentSoft : colors.fg;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    onSelect(option.key);
                    sheetRef.current?.dismiss();
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    { backgroundColor: selected ? colors.accentSoft : pressed ? colors.chip : 'transparent' },
                  ]}
                >
                  {option.glyph ? <PixelGlyph name={option.glyph} cat={option.glyph} size={24} /> : null}
                  <Text numberOfLines={1} style={[styles.rowText, { color: ink, fontFamily: selected ? fonts.bodyBold : fonts.body }]}>
                    {option.label}
                  </Text>
                  {selected ? <PixelMark name="check" color={ink} /> : null}
                </Pressable>
              );
            })}
          </View>
        </BottomSheetScrollView>
      </BottomSheetModal>
    );
  },
);

const styles = StyleSheet.create({
  headingRow: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 16, lineHeight: 22 },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 13, lineHeight: 18 },
  rows: { gap: 2, marginTop: 4 },
  row: { height: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 },
  rowText: { flex: 1, fontSize: 15, lineHeight: 20 },
});
