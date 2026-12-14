import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReduceMotion } from '../../hooks/useAccessibilityFlag';

type Props = {
  color: string;
  size?: number;
  gap?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

const OPACITY_STEPS = [
  [1, 0.55, 0.25],
  [0.55, 1, 0.55],
  [0.25, 0.55, 1],
] as const;

/** 도트 3칸 로딩 표시(misc_v2 E2 — 원형 ActivityIndicator 대체) */
export function PixelLoadingDots({
  color,
  size = 6,
  gap = 6,
  accessibilityLabel = '불러오는 중',
  style,
  testID = 'pixel-loading-dots',
}: Props) {
  const reduceMotion = useReduceMotion();
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    const timer = setInterval(() => {
      setPhase((prev) => (prev + 1) % OPACITY_STEPS.length);
    }, 360);
    return () => clearInterval(timer);
  }, [reduceMotion]);

  const opacities = reduceMotion ? OPACITY_STEPS[0] : OPACITY_STEPS[phase];

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      style={[styles.row, { gap }, style]}
    >
      {opacities.map((opacity, idx) => (
        <View
          key={idx}
          testID={`${testID}-dot-${idx}`}
          style={{
            width: size,
            height: size,
            backgroundColor: color,
            opacity,
            borderRadius: 0,
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
