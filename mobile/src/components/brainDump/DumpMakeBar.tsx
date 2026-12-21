import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import PixelGlyph from '../common/PixelGlyph';

/**
 * 화면 맨 아래(제스처 영역 위) 띠. 만들기는 큰 주 버튼이라 누르는 상자 52 = 보이는 52(띠 48 + 테두리 2·2)다.
 * 줄 위아래 안쪽 8이 곧 보이는 간격 8이고, 줄 높이 8 + 52 + 8 = 68.
 * 24 재생 그림은 crispDp로 기기 배율의 정수 픽셀에 맞춰 커지지만 배율 0.75 이상에서 가장 큰 값이 32dp(0.75·1.5배)라
 * 8 + 32 + 8 = 48 ≤ 띠 48, 줄이 자라지 않는다.
 * 줄 높이는 고정하지 않는다(글자 배율이 크면 띠가 자란다). 띠 자리는 목록 ScrollView와 나란한 형제 배치로 잡혀 상수로 예약하지 않는다.
 */
export const MAKE_BAR = { padV: 8, padLeft: 16, padRight: 16 } as const;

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
    paddingVertical: MAKE_BAR.padV,
    paddingLeft: MAKE_BAR.padLeft,
    paddingRight: MAKE_BAR.padRight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sum: { flex: 1, fontSize: 12.5, lineHeight: 18 },
  error: { paddingTop: 8, paddingHorizontal: MAKE_BAR.padLeft, fontSize: 12.5, lineHeight: 18 },
});
