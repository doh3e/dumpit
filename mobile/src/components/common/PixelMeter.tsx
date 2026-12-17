import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from './hit';

const STEPS = 20;

type Props = {
  /** 0..1 범위의 중요도 값. 5점 단위가 아닌 기존값은 가까운 5점 단위로 반올림 표시하고, 조작 시에만 onChange 호출(§9.1) */
  value: number;
  onChange: (next: number) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  testID?: string;
};

/** 0..1 값을 0..20 칸 수로 반올림 */
export function scoreToSteps(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(STEPS, Math.max(0, Math.round(value * STEPS)));
}

/** 0..20 칸 수를 정확한 0.05 배수(0..1)로 변환 */
export function stepsToScore(steps: number): number {
  const clamped = Math.min(STEPS, Math.max(0, Math.round(steps)));
  return Number((clamped / STEPS).toFixed(2));
}

/**
 * 20칸 중요도 막대(설계 §4 · §9.1 · parts_v1 기준).
 * 5점 단위(0.05), 마지막 켠 칸이 손잡이(높이 20). 막대 탭/드래그 및 −/+ 5점 조절 버튼·TalkBack adjustable 지원.
 */
export function PixelMeter({
  value,
  onChange,
  accessibilityLabel = '중요도',
  disabled = false,
  testID,
}: Props) {
  const { colors, fonts } = useTheme();
  const [barWidth, setBarWidth] = useState(0);
  const filled = scoreToSteps(value);
  const percent = Math.round(Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0)) * 100);

  const commitSteps = (nextSteps: number) => {
    if (disabled) return;
    const clamped = Math.min(STEPS, Math.max(0, nextSteps));
    onChange(stepsToScore(clamped));
  };

  const handleTouch = (e: GestureResponderEvent) => {
    if (disabled || barWidth <= 0) return;
    const x = e.nativeEvent.locationX;
    const ratio = Math.min(1, Math.max(0, x / barWidth));
    const nextSteps = Math.max(0, Math.min(STEPS, Math.ceil(ratio * STEPS)));
    commitSteps(nextSteps);
  };

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (disabled) return;
    if (event.nativeEvent.actionName === 'increment') commitSteps(filled + 1);
    else if (event.nativeEvent.actionName === 'decrement') commitSteps(filled - 1);
  };

  return (
    <View style={[styles.wrap, { opacity: disabled ? 0.5 : 1 }]} testID={testID}>
      <View style={styles.controlsRow}>
        <Pressable
          onPress={() => commitSteps(filled - 1)}
          disabled={disabled || filled <= 0}
          accessibilityRole="button"
          accessibilityLabel={`${accessibilityLabel} 5점 낮추기`}
          accessibilityState={{ disabled: disabled || filled <= 0 }}
          style={({ pressed }) => [
            styles.stepBtn,
            { backgroundColor: pressed ? colors.chip : 'transparent' },
          ]}
        >
          <Text style={[styles.stepText, { color: colors.fg, fontFamily: fonts.chrome }]}>−</Text>
        </Pressable>

        <View
          testID="pixel-meter-bar"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={accessibilityLabel}
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={handleAccessibilityAction}
          onLayout={(e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => !disabled}
          onMoveShouldSetResponder={() => !disabled}
          onResponderGrant={handleTouch}
          onResponderMove={handleTouch}
          style={styles.barTouch}
        >
          <View style={styles.bar}>
            {Array.from({ length: STEPS }, (_, i) => {
              const isHead = filled > 0 && i === filled - 1;
              const isOn = i < filled;
              return (
                <View
                  key={i}
                  testID={`meter-cell-${i}`}
                  style={[
                    styles.cell,
                    isHead && styles.headCell,
                    { backgroundColor: isOn ? colors.accentFill : colors.line },
                  ]}
                />
              );
            })}
          </View>
        </View>

        <Pressable
          onPress={() => commitSteps(filled + 1)}
          disabled={disabled || filled >= STEPS}
          accessibilityRole="button"
          accessibilityLabel={`${accessibilityLabel} 5점 높이기`}
          accessibilityState={{ disabled: disabled || filled >= STEPS }}
          style={({ pressed }) => [
            styles.stepBtn,
            { backgroundColor: pressed ? colors.chip : 'transparent' },
          ]}
        >
          <Text style={[styles.stepText, { color: colors.fg, fontFamily: fonts.chrome }]}>+</Text>
        </Pressable>
      </View>

      <View style={styles.scaleRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={[styles.scaleText, { color: colors.sub, fontFamily: fonts.body }]}>낮음</Text>
        <Text style={[styles.scaleText, { color: colors.sub, fontFamily: fonts.body }]}>보통</Text>
        <Text style={[styles.scaleText, { color: colors.sub, fontFamily: fonts.body }]}>높음</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  stepText: { fontSize: 16, lineHeight: 20 },
  barTouch: {
    flex: 1,
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 20,
  },
  cell: {
    flex: 1,
    height: 12,
    borderRadius: 0,
  },
  headCell: {
    height: 20,
  },
  scaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: MIN_TOUCH + 6,
  },
  scaleText: { fontSize: 12, lineHeight: 16 },
});
