import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';

type Props = { total?: number; filled: number; label: string; cell?: number; gap?: number };

export default function SegmentBar({ total = 20, filled, label, cell = 16, gap = 3 }: Props) {
  const { colors } = useTheme();
  const now = Math.min(total, Math.max(0, Math.round(filled)));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: total, now }}
      style={[styles.row, { gap }]}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          testID="segment"
          style={{ width: cell, height: cell, backgroundColor: i < now ? colors.accentFill : colors.line }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap' } });
