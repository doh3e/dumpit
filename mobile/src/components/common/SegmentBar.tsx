import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useTheme } from '../../theme/useTheme';

type Props = { total?: number; filled: number; label: string; cell?: number; gap?: number };

// 웹 .px-seg와 같은 단계: 칸 16(간격 3) -> 12·10·8(간격 2)로 줄여 한 줄에 맞춘다. 모두 정수 dp.
const SHRINK = [12, 10, 8];

function fit(total: number, cell: number, gap: number, width: number): { cell: number; gap: number } {
  const need = (c: number, g: number) => total * c + (total - 1) * g;
  if (width <= 0 || need(cell, gap) <= width) return { cell, gap };
  const g = Math.min(gap, 2);
  for (const c of SHRINK) {
    if (c < cell && need(c, g) <= width) return { cell: c, gap: g };
  }
  return { cell: Math.min(cell, SHRINK[SHRINK.length - 1]), gap: g };
}

export default function SegmentBar({ total = 20, filled, label, cell = 16, gap = 3 }: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const safe = Number.isFinite(filled) ? filled : 0;
  const now = Math.min(total, Math.max(0, Math.round(safe)));
  const size = fit(total, cell, gap, width);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: total, now }}
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width))}
      style={[styles.row, { gap: size.gap }]}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          testID="segment"
          style={{ width: size.cell, height: size.cell, backgroundColor: i < now ? colors.accentFill : colors.line }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignSelf: 'stretch' } });
