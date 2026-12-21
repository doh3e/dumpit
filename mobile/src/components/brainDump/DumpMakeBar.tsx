import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import PixelGlyph from '../common/PixelGlyph';

/** 화면 맨 아래(제스처 영역 위) 띠. 높이 64 = 큰 주 버튼(누르는 48 = 보이는 48) + 위아래 8 */
export const MAKE_BAR = { height: 64, padLeft: 16, padRight: 16 } as const;

type Props = {
  counts: { tasks: number; ideas: number; selected: number };
  busy: boolean;
  /** 항목을 가리키지 못한 확정 오류 */
  error: string | null;
  onMake: () => void;
  /** 제스처 영역 높이 */
  bottomInset: number;
};

/** 만들기 줄: 위 점선 + "할 일 t · 아이디어 i" + [만들기 (N)]. N은 고른 항목 수(둘 다는 1), 0이면 막는다. */
export default function DumpMakeBar({ counts, busy, error, onMake, bottomInset }: Props) {
  const { colors, fonts } = useTheme();
  return (
    <View testID="dump-make-bar" style={{ backgroundColor: colors.bg, paddingBottom: bottomInset }}>
      <PixelDots />
      {error ? (
        <Text style={[styles.error, { color: colors.warnText, fontFamily: fonts.bodyBold }]}>{error}</Text>
      ) : null}
      <View testID="dump-make-row" style={styles.row}>
        <Text numberOfLines={1} style={[styles.sum, { color: colors.fg, fontFamily: fonts.chrome }]}>
          {`할 일 ${counts.tasks} · 아이디어 ${counts.ideas}`}
        </Text>
        <PixelButton
          label={`만들기 (${counts.selected})`}
          onPress={onMake}
          disabled={counts.selected === 0}
          busy={busy}
          size="lg"
          icon={<PixelGlyph name="play" size={24} tone="mono" color={colors.onAccent} />}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: MAKE_BAR.height,
    paddingLeft: MAKE_BAR.padLeft,
    paddingRight: MAKE_BAR.padRight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sum: { flex: 1, fontSize: 12.5, lineHeight: 18 },
  error: { paddingTop: 8, paddingHorizontal: MAKE_BAR.padLeft, fontSize: 12.5, lineHeight: 18 },
});
