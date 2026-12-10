import { PixelRatio, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { crispDp } from './PixelGlyph';

const GRID = 12;
// 웹 PixelMark.jsx와 같은 경로여야 한다.
const PATHS = {
  check: 'M1 5h2v2h-2zM2 6h2v2h-2zM3 7h2v2h-2zM4 8h2v2h-2zM5 7h2v2h-2zM6 6h2v2h-2zM7 5h2v2h-2zM8 4h2v2h-2zM9 3h2v2h-2zM10 2h2v2h-2z',
  chevron: 'M2 4h2v1h-2zM3 5h2v1h-2zM4 6h2v1h-2zM5 7h2v1h-2zM6 6h2v1h-2zM7 5h2v1h-2zM8 4h2v1h-2z',
  plus: 'M5 2h2v3h3v2h-3v3h-2v-3h-3v-2h3z',
} as const;

type Props = {
  name: keyof typeof PATHS;
  size?: number;
  color: string;
  /** 90° 배수만 받는다 — 정사각 격자가 물리 픽셀에 그대로 맞는다 */
  rotate?: 0 | 90 | 180 | 270;
};

export default function PixelMark({ name, size = GRID, color, rotate = 0 }: Props) {
  const dp = crispDp(size, GRID, PixelRatio.get());
  const mark = (
    <Svg
      width={dp}
      height={dp}
      viewBox={`0 0 ${GRID} ${GRID}`}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path d={PATHS[name]} fill={color} />
    </Svg>
  );
  if (rotate === 0) return mark;
  return (
    <View
      testID="pixel-mark-rotate"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ transform: [{ rotate: `${rotate}deg` }] }}
    >
      {mark}
    </View>
  );
}
