import { PixelRatio } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { crispDp } from './PixelGlyph';

const GRID = 12;
// 웹 PixelMark.jsx와 같은 경로여야 한다.
const CHECK = 'M1 5h2v2h-2zM2 6h2v2h-2zM3 7h2v2h-2zM4 8h2v2h-2zM5 7h2v2h-2zM6 6h2v2h-2zM7 5h2v2h-2zM8 4h2v2h-2zM9 3h2v2h-2zM10 2h2v2h-2z';

type Props = { name: 'check'; size?: number; color: string };

export default function PixelMark({ size = GRID, color }: Props) {
  const dp = crispDp(size, GRID, PixelRatio.get());
  return (
    <Svg
      width={dp}
      height={dp}
      viewBox={`0 0 ${GRID} ${GRID}`}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path d={CHECK} fill={color} />
    </Svg>
  );
}
