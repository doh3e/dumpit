import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useReduceMotion } from '../../hooks/useAccessibilityFlag';
import { useTheme } from '../../theme/useTheme';

type Props = {
  total?: number;
  filled: number;
  label: string;
  cell?: number;
  gap?: number;
  /** 경고색 칸 [from, to] — 1부터 세는 닫힌 구간. 켠 칸은 켠 색이 이긴다(웹 SegmentBar.jsx와 같다) */
  warn?: [number, number] | null;
  /** 마지막으로 켠 칸이 깜빡인다. 움직임 줄이기면 멈춘다 */
  blinkHead?: boolean;
};

// 웹 .px-seg와 같은 단계: 칸 16(간격 3) -> 12·10·8(간격 2)로 줄여 한 줄에 맞춘다. 모두 정수 dp.
const SHRINK = [12, 10, 8];
// 웹 px-seg-blink(1s steps(1), 50%에 꺼짐)의 반 주기
const BLINK_HALF_MS = 500;

function fit(total: number, cell: number, gap: number, width: number): { cell: number; gap: number } {
  const need = (c: number, g: number) => total * c + (total - 1) * g;
  if (width <= 0 || need(cell, gap) <= width) return { cell, gap };
  const g = Math.min(gap, 2);
  for (const c of SHRINK) {
    if (c < cell && need(c, g) <= width) return { cell: c, gap: g };
  }
  return { cell: Math.min(cell, SHRINK[SHRINK.length - 1]), gap: g };
}

function BlinkCell({ size, on, off }: { size: number; on: string; off: string }) {
  const reduced = useReduceMotion();
  const [dark, setDark] = useState(false);
  useEffect(() => {
    if (reduced) return undefined;
    const timer = setInterval(() => setDark((current) => !current), BLINK_HALF_MS);
    return () => clearInterval(timer);
  }, [reduced]);
  return <View testID="segment" style={{ width: size, height: size, backgroundColor: dark && !reduced ? off : on }} />;
}

export default function SegmentBar({ total = 20, filled, label, cell = 16, gap = 3, warn = null, blinkHead = false }: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const safe = Number.isFinite(filled) ? filled : 0;
  const now = Math.min(total, Math.max(0, Math.round(safe)));
  const size = fit(total, cell, gap, width);
  const colorOf = (n: number) => {
    if (n <= now) return colors.accentFill;
    return warn != null && n >= warn[0] && n <= warn[1] ? colors.warn : colors.line;
  };
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: total, now }}
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width))}
      style={[styles.row, { gap: size.gap }]}
    >
      {Array.from({ length: total }, (_, i) => (
        blinkHead && i + 1 === now ? (
          <BlinkCell key={i} size={size.cell} on={colorOf(i + 1)} off={colors.line} />
        ) : (
          <View key={i} testID="segment" style={{ width: size.cell, height: size.cell, backgroundColor: colorOf(i + 1) }} />
        )
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignSelf: 'stretch' } });
