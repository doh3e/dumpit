import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme/useTheme';

type Props = { color?: string; dot?: number; gap?: number; style?: StyleProp<ViewStyle>; testID?: string };

// borderStyle 'dotted'는 한쪽 변에서 플랫폼마다 다르게 그려서 쓰지 않는다.
export default function PixelDots({ color, dot = 2, gap = 2, style, testID }: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const count = Math.max(0, Math.floor((width + gap) / (dot + gap)));
  const fill = color ?? colors.pxDot;
  return (
    <View
      style={[styles.row, { height: dot, gap }, style]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} testID="dot" style={{ width: dot, height: dot, backgroundColor: fill }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', overflow: 'hidden' } });
