import { PixelRatio } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LOGOS, type PixelLogoData, type PixelLogoVariant } from '../../assets/pixel/logo.generated';
import { crispDp } from './PixelGlyph';

type Props = {
  variant?: PixelLogoVariant;
  /** 격자 1칸의 기준 dp. 실제 크기는 crispDp로 기기 배율에 맞춰 조금 달라진다 */
  scale?: number;
  /** 빈 문자열이면 장식으로 숨긴다 */
  title?: string;
};

export default function PixelLogo({ variant = 'text', scale = 1, title = '덤핏' }: Props) {
  if (!Object.hasOwn(LOGOS, variant)) throw new Error(`PixelLogo: unknown variant "${variant}"`);
  const logo: PixelLogoData = LOGOS[variant];
  if (!Number.isInteger(scale) || scale < 1) console.error('PixelLogo: scale must be a positive integer');

  const ratio = PixelRatio.get();
  const a11y = title
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: title }
    : { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };

  return (
    <Svg
      width={crispDp(logo.w * scale, logo.w, ratio)}
      height={crispDp(logo.h * scale, logo.h, ratio)}
      viewBox={`0 0 ${logo.w} ${logo.h}`}
      {...a11y}
    >
      {logo.layers.map((layer, i) => <Path key={i} d={layer.d} fill={layer.color} />)}
    </Svg>
  );
}
