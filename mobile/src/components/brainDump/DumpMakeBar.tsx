import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import PixelGlyph from '../common/PixelGlyph';

/**
 * 화면 맨 아래(제스처 영역 위) 띠. 만들기는 큰 주 버튼에 24 재생 그림이 붙어 띠 = 그림 24 + 위아래 12 = 48(누르는 상자)이고,
 * 테두리가 위아래 2씩 바깥에 그려져 보이는 높이는 52다. 줄 위아래 안쪽 10 − 테두리 2 = 보이는 8, 1×에서 줄 높이 10 + 48 + 10 = 68.
 * 줄 높이를 고정하지 않는다: 그림은 crispDp로 기기 배율의 정수 픽셀에 맞춰져 2.625·2.75배에서 27.4·26.2dp(보이는 55.4·54.2)로
 * 커지고, 그만큼 줄이 자라 보이는 위아래 8이 남는다. 띠 자리는 목록 ScrollView와 나란한 형제 배치로 잡혀 상수로 예약하지 않는다.
 */
export const MAKE_BAR = { padV: 10, padLeft: 16, padRight: 16 } as const;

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
