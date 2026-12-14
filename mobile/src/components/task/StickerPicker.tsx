import { useQuery } from '@tanstack/react-query';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { fetchOwnedStickers } from '../../api/shop';
import { keys } from '../../query/keys';
import { STICKER_SPRITES } from '../../tasks/stickers';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelFrame from '../common/PixelFrame';

type Props = {
  current: string | null;
  onSelect: (code: string | null) => void;
  disabled?: boolean;
};

/** 보유 스티커 그리드 — GET /shop/catalog에서 owned STICKER만 (정수배 32px, 0px 도트 틀) */
export function StickerPicker({ current, onSelect, disabled }: Props) {
  const { colors, fonts } = useTheme();
  const owned = useQuery({ queryKey: keys.catalog, queryFn: fetchOwnedStickers, staleTime: 5 * 60_000 });
  const codes = (owned.data ?? []).filter((c) => STICKER_SPRITES[c]);

  if (owned.isLoading) return null;
  if (codes.length === 0) {
    return (
      <Text style={[styles.empty, { color: colors.sub, fontFamily: fonts.body }]}>
        상점에서 스티커를 구매할 수 있어요
      </Text>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.grid}>
        {codes.map((code) => {
          const sprite = STICKER_SPRITES[code];
          const selected = current === code;
          return (
            <Pressable
              key={code}
              onPress={disabled ? undefined : () => onSelect(code)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`스티커 ${sprite.name}`}
              accessibilityState={{ selected, disabled: !!disabled }}
              style={styles.cellTarget}
            >
              {selected ? (
                <PixelFrame
                  color={colors.pxLine}
                  style={[styles.cell, { backgroundColor: colors.accentSoft, opacity: disabled ? 0.45 : 1 }]}
                >
                  <Image source={sprite.img} style={styles.img} resizeMode="contain" />
                  <Text style={[styles.name, { color: colors.onAccentSoft, fontFamily: fonts.chrome }]}>
                    {sprite.name}
                  </Text>
                </PixelFrame>
              ) : (
                <View
                  style={[
                    styles.cell,
                    styles.cellIdle,
                    { backgroundColor: colors.bg, borderBottomColor: colors.sub, opacity: disabled ? 0.45 : 1 },
                  ]}
                >
                  <Image source={sprite.img} style={styles.img} resizeMode="contain" />
                  <Text style={[styles.name, { color: colors.fg, fontFamily: fonts.chrome }]}>
                    {sprite.name}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      {current ? (
        <Pressable
          onPress={disabled ? undefined : () => onSelect(null)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="스티커 떼기"
          accessibilityState={{ disabled: !!disabled }}
          style={({ pressed }) => [
            styles.clearBtn,
            { backgroundColor: pressed && !disabled ? colors.chip : 'transparent', opacity: disabled ? 0.45 : 1 },
          ]}
        >
          <Text style={[styles.clearText, { color: colors.sub, fontFamily: fonts.display }]}>
            스티커 떼기 ×
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  cellTarget: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH },
  cell: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 68,
    minHeight: 68,
    borderRadius: 0,
  },
  cellIdle: { borderBottomWidth: 2 },
  img: { width: 32, height: 32 },
  name: { fontSize: 12, lineHeight: 16 },
  clearBtn: {
    alignSelf: 'flex-start',
    minHeight: MIN_TOUCH,
    paddingHorizontal: 4,
    justifyContent: 'center',
    borderRadius: 0,
  },
  clearText: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  empty: { fontSize: 13, lineHeight: 19 },
});
