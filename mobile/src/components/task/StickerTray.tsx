import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fetchOwnedStickers } from '../../api/shop';
import { keys } from '../../query/keys';
import { STICKER_SPRITES } from '../../tasks/stickers';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import TextLink, { TEXT_LINK_DISABLED_OPACITY, TEXT_LINK_PAD } from '../common/TextLink';
import { SpriteImage } from '../shop/SpriteImage';

type Props = {
  current: string | null;
  onSelect: (code: string | null) => void;
  disabled?: boolean;
  /** 바텀시트 안에서는 시트를 먼저 닫고 가야 한다 — 시트가 내비게이터 위 포털에 그려져 상점 화면을 가린다 */
  onOpenShop?: () => void;
};

export function openStickerShop() {
  router.push('/shop' as Href);
}

const CELL = 44;
const STICKER = 32;
// 누르는 상자(48) 안에 보이는 칸(44)을 가운데 둔다: 칸 사이 보이는 간격 8 = 4 + 2×2
const CELL_INSET = (MIN_TOUCH - CELL) / 2;

/** 제목 아래 펼침 스티커 목록(스펙 §5.3, 웹 StickerTray와 같은 구성) — 상점 구매 + 업적 전용 스티커 */
export function StickerTray({ current, onSelect, disabled = false, onOpenShop = openStickerShop }: Props) {
  const { colors, fonts } = useTheme();
  const owned = useQuery({ queryKey: keys.ownedStickers, queryFn: fetchOwnedStickers, staleTime: 5 * 60_000 });
  const codes = (owned.data ?? []).filter((c) => STICKER_SPRITES[c]);

  return (
    <View testID="sticker-tray" style={[styles.tray, { backgroundColor: colors.chip }]}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>
          스티커
        </Text>
        <View style={styles.spacer} />
        {current ? (
          <TextLink
            label="떼기"
            accessibilityLabel="스티커 떼기"
            danger
            disabled={disabled}
            onPress={() => onSelect(null)}
          />
        ) : null}
        {codes.length > 0 ? (
          <TextLink label="상점에서 더 보기" onPress={onOpenShop} style={styles.linkEnd} />
        ) : null}
      </View>

      {owned.isLoading ? (
        <Text style={[styles.note, { color: colors.fg, fontFamily: fonts.bodyBold }]}>불러오는 중...</Text>
      ) : codes.length === 0 ? (
        <View>
          <Text style={[styles.note, { color: colors.fg, fontFamily: fonts.bodyBold }]}>보유한 스티커가 없어요</Text>
          <TextLink label="상점에서 스티커를 살 수 있어요" onPress={onOpenShop} style={styles.emptyLink} />
        </View>
      ) : (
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
                accessibilityState={{ selected, disabled }}
                style={styles.cellTarget}
              >
                {({ pressed }) => (
                  <View
                    testID={`sticker-cell-${code}`}
                    style={[
                      styles.cell,
                      { backgroundColor: selected ? colors.accentSoft : pressed && !disabled ? colors.line : colors.card },
                      selected && { borderWidth: 2, borderColor: colors.onAccentSoft },
                      disabled && styles.disabled,
                    ]}
                  >
                    <SpriteImage sprite={sprite} size={STICKER} />
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tray: { padding: 8 },
  // 머리 줄은 글자 링크의 누르는 높이 48이라 위 안쪽 여백 8을 겹쳐 쓴다(웹 .px-sticker-tray-head와 같은 처리)
  head: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH, marginTop: -8 },
  title: { fontSize: 14, lineHeight: 20 },
  spacer: { flex: 1 },
  linkEnd: { marginRight: -TEXT_LINK_PAD },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, margin: -CELL_INSET },
  cellTarget: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  cell: { width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: TEXT_LINK_DISABLED_OPACITY },
  // 웹 text-xs font-bold text-dark와 같다(--sub는 chip 위에서 4.5:1에 못 미친다)
  note: { fontSize: 12, lineHeight: 16 },
  // 머리 줄처럼 아래 안쪽 여백 8을 겹쳐 쓰고, 글자를 안쪽 8 선에 맞춘다
  emptyLink: { marginLeft: -TEXT_LINK_PAD, marginBottom: -8 },
});
