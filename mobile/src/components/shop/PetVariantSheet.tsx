import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetFocus } from '../../a11y/useSheetFocus';
import type { CatalogItem } from '../../api/types';
import { useContentFrame } from '../../layout/useContentFrame';
import { petSpriteFor } from '../../shop/petSprites';
import { useTheme } from '../../theme/useTheme';
import { RetroButton } from '../retro/RetroButton';
import { PixelSprite } from './PixelSprite';

type PetVariantSheetProps = {
  item: CatalogItem | null;
  selectedVariant: string;
  busy: boolean;
  coinBalance: number;
  onSelect: (variant: string) => void;
  onConfirm: () => void;
  onDismiss: () => void;
};

export const PetVariantSheet = forwardRef<BottomSheetModal, PetVariantSheetProps>(
  function PetVariantSheet({ item, selectedVariant, busy, coinBalance, onSelect, onConfirm, onDismiss }, ref) {
    const { colors, fonts } = useTheme();
    const insets = useSafeAreaInsets();
    const frame = useContentFrame(20);
    const { height } = useWindowDimensions();
    const topInset = insets.top + 12;
    const modalRef = useRef<BottomSheetModal>(null);
    const openRef = useRef(false);
    const { headingRef, onChange } = useSheetFocus();
    useImperativeHandle(ref, () => modalRef.current!);

    useEffect(() => {
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!openRef.current) return false;
        modalRef.current?.dismiss();
        return true;
      });
      return () => listener.remove();
    }, []);

    if (!item) return null;
    const selected = item.variants?.find((variant) => variant.code === selectedVariant);
    const idle = petSpriteFor(item.code, selectedVariant);
    const action = petSpriteFor(item.code, selectedVariant, 'action');
    const insufficient = !item.owned && coinBalance < item.price;

    return (
      <BottomSheetModal
        ref={modalRef}
        enableDynamicSizing
        topInset={topInset}
        maxDynamicContentSize={Math.max(0, height - topInset - insets.bottom - 12)}
        onChange={(index) => { openRef.current = index >= 0; onChange(index); }}
        onDismiss={() => { openRef.current = false; onChange(-1); onDismiss(); }}
        backgroundStyle={{ backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line }}
        handleIndicatorStyle={{ backgroundColor: colors.line }}
      >
        <BottomSheetScrollView
          accessibilityViewIsModal
          contentContainerStyle={StyleSheet.flatten([styles.body, frame, { paddingBottom: insets.bottom + 24 }])}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.headingRow}>
            <Text ref={headingRef} accessibilityRole="header" style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>{item.name} 외형 선택</Text>
            <Pressable onPress={() => modalRef.current?.dismiss()} accessibilityRole="button" accessibilityLabel="외형 선택 닫기" style={({ pressed }) => [styles.close, { backgroundColor: pressed ? colors.chip : 'transparent' }]}>
              <Text style={{ color: colors.fg, fontFamily: fonts.chrome }}>✕</Text>
            </Pressable>
          </View>
          <Text style={[styles.bodyText, { color: colors.sub, fontFamily: fonts.body }]}>{item.variants?.length ?? 0}종 모두 포함 · 언제든 변경 가능</Text>
          <Text style={[styles.selectedName, { color: colors.fg, fontFamily: fonts.display }]}>{selected?.name ?? item.name}</Text>
          <View style={styles.comparison}>
            {([{ label: '대기', sprite: idle }, { label: '다른 동작', sprite: action }] as const).map(({ label, sprite }) => (
              <View key={label} style={styles.comparisonItem}>
                {sprite && <PixelSprite sprite={sprite} size={96} />}
                <Text style={[styles.bodyText, { color: colors.sub, fontFamily: fonts.body }]}>{label}</Text>
              </View>
            ))}
          </View>
          <View style={styles.choices}>
            {item.variants?.map((variant) => {
              const selectedChoice = variant.code === selectedVariant;
              const sprite = petSpriteFor(item.code, variant.code);
              return (
                <Pressable
                  key={variant.code}
                  disabled={busy}
                  onPress={() => onSelect(variant.code)}
                  accessibilityRole="button"
                  accessibilityLabel={`${variant.name} 선택`}
                  accessibilityState={{ selected: selectedChoice, disabled: busy }}
                  style={({ pressed }) => [styles.choice, { borderColor: selectedChoice ? colors.accent2 : colors.line, backgroundColor: pressed || selectedChoice ? colors.chip : colors.card }]}
                >
                  {sprite && <PixelSprite sprite={sprite} size={48} />}
                  <Text style={[styles.choiceText, { color: colors.fg, fontFamily: fonts.body }]}>{variant.name}</Text>
                  {selectedChoice && <Text accessibilityElementsHidden importantForAccessibility="no" style={{ color: colors.accent2Text }}>✓</Text>}
                </Pressable>
              );
            })}
          </View>
          {insufficient && <Text style={[styles.bodyText, { color: colors.sub, fontFamily: fonts.body }]}>코인이 부족해요. 보유 {coinBalance}코인</Text>}
          <RetroButton appearance="refined" label={item.owned ? '이 외형으로 장착' : `${item.price}코인으로 구매`} onPress={onConfirm} busy={busy} disabled={insufficient || !selected} />
        </BottomSheetScrollView>
      </BottomSheetModal>
    );
  },
);

const styles = StyleSheet.create({
  body: { padding: 20, gap: 12 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, flex: 1 },
  close: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  bodyText: { fontSize: 12 },
  selectedName: { fontSize: 15, textAlign: 'center' },
  comparison: { flexDirection: 'row', gap: 12 },
  comparisonItem: { flex: 1, alignItems: 'center', gap: 8 },
  choices: { gap: 8 },
  choice: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderWidth: 1.5, borderRadius: 8 },
  choiceText: { flex: 1, fontSize: 14 },
});
