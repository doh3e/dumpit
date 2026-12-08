import { PixelRatio } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { PIXEL_ART, type PixelArtData, type PixelArtName } from '../../assets/pixel/icons.generated';
import { crispDp } from './PixelGlyph';

type Props = {
  name: PixelArtName;
  /** 격자 1칸의 기준 dp. 실제 크기는 crispDp로 기기 배율에 맞춰 조금 달라진다 */
  scale?: number;
  /** 없으면 장식으로 숨긴다 */
  title?: string;
};

export default function PixelArt({ name, scale = 1, title }: Props) {
  if (!Object.hasOwn(PIXEL_ART, name)) throw new Error(`PixelArt: unknown art "${name}"`);
  if (!Number.isInteger(scale) || scale < 1) console.error('PixelArt: scale must be a positive integer');
  const art: PixelArtData = PIXEL_ART[name];

  const dp = crispDp(art.grid * scale, art.grid, PixelRatio.get());
  const a11y = title
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: title }
    : { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };

  return (
    <Svg width={dp} height={dp} viewBox={`0 0 ${art.grid} ${art.grid}`} {...a11y}>
      {art.layers.map((layer, i) => <Path key={i} d={layer.d} fill={layer.color} />)}
    </Svg>
  );
}
