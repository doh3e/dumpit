import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/useTheme';

type Props = {
  /** 0..total 범위의 채워진 칸 수 */
  filled: number;
  total?: number;
  label: string;
  dimmed?: boolean;
  valueNow?: number;
  valueMax?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * 20칸 도트 진행 막대 (mypage_v2 업적 · 루틴 기록 공용).
 * 빨강 강조 1개 규칙에 따라 대표색 대신 본문색(colors.fg)으로 채우고, 빈 칸은 colors.line을 쓴다.
 */
export function PixelProgressCells({
  filled,
  total = 20,
  label,
  dimmed = false,
  valueNow,
  valueMax,
  style,
  testID,
}: Props) {
  const { colors } = useTheme();
  const safeFilled = Math.min(total, Math.max(0, Math.round(Number.isFinite(filled) ? filled : 0)));
  const max = valueMax ?? total;
  const now = Math.min(max, Math.max(0, valueNow ?? safeFilled));

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now }}
      style={[styles.track, dimmed && styles.dimmed, style]}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          testID={testID ? `${testID}-cell-${i}` : undefined}
          style={[
            styles.cell,
            { backgroundColor: i < safeFilled ? colors.fg : colors.line },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 10,
  },
  dimmed: {
    opacity: 0.45,
  },
  cell: {
    flex: 1,
    height: 10,
    borderRadius: 0,
  },
});
