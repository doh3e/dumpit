import { PixelRatio } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  CAT_DUOTONE,
  PIXEL_GRID,
  PIXEL_ICONS,
  type PixelArtLayer,
  type PixelCatKey,
  type PixelIconData,
  type PixelIconName,
} from '../../assets/pixel/icons.generated';
import { useTheme } from '../../theme/useTheme';

// 웹 PixelIcon.jsx와 같은 값이어야 한다. 라이트·다크 구분 없음.
const GOLD = { line: '#7A4A0A', fill: '#F5C842' };
const WARN = { line: '#7A3A12', fill: '#F6D9A8' };

/**
 * 물리 픽셀이 grid의 정수배(최소 1배)가 되는, baseDp에 가장 가까운 dp.
 * react-native-svg에는 shape-rendering이 없고 안드로이드는 늘 안티앨리어싱하므로,
 * 칸 경계를 물리 픽셀에 맞추는 이 크기가 도트 선명도를 지키는 유일한 장치다.
 */
export function crispDp(baseDp: number, grid: number, pixelRatio: number): number {
  return (grid * Math.max(1, Math.round((baseDp * pixelRatio) / grid))) / pixelRatio;
}

type Layer = { d: string | null; color: string };

type Props = {
  name: PixelIconName;
  /** 기준 dp. 실제 크기는 crispDp로 기기 배율에 맞춰 조금 달라진다 */
  size?: number;
  cat?: PixelCatKey;
  color?: string;
  /** 'mono': line 층 하나만 color로 그린다(art 아이콘은 지원 안 함) */
  tone?: 'mono';
  accessibilityLabel?: string;
};

function layersOf(
  icon: PixelIconData,
  name: PixelIconName,
  cat: PixelCatKey | undefined,
  mono: string,
  tone: 'mono' | undefined,
): Layer[] {
  if (tone === 'mono') {
    if (icon.kind === 'art') {
      console.error(`PixelGlyph: tone "mono" is not supported for art icon "${name}"`);
    } else {
      return [{ d: icon.line, color: mono }];
    }
  }
  switch (icon.kind) {
    case 'cat': {
      if (!cat) console.error(`PixelGlyph: cat color required for "${name}"`);
      const duo = CAT_DUOTONE[cat ?? (name as PixelCatKey)];
      return [{ d: icon.line, color: duo.line }, { d: icon.fill, color: duo.fill }];
    }
    case 'gold':
      return [{ d: icon.line, color: GOLD.line }, { d: icon.fill, color: GOLD.fill }];
    case 'warn':
      return [{ d: icon.line, color: WARN.line }, { d: icon.fill, color: WARN.fill }];
    case 'mono':
      return [{ d: icon.line, color: mono }, { d: icon.fill, color: mono }];
    case 'art':
      return icon.layers;
  }
}

export default function PixelGlyph({ name, size, cat, color, tone, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  const icon: PixelIconData | undefined = PIXEL_ICONS[name];
  if (!icon) throw new Error(`PixelGlyph: unknown icon "${name}"`);

  // energy-sm(16칸)처럼 칸 수가 다른 아이콘은 그 칸 수가 viewBox·정수배·기본 크기의 기준이다.
  const grid = icon.grid ?? PIXEL_GRID;
  const dp = crispDp(size ?? grid, grid, PixelRatio.get());
  const a11y = accessibilityLabel
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
    : { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };

  return (
    <Svg width={dp} height={dp} viewBox={`0 0 ${grid} ${grid}`} {...a11y}>
      {layersOf(icon, name, cat, color ?? colors.fg, tone)
        .filter((layer): layer is PixelArtLayer => Boolean(layer.d))
        .map((layer, i) => <Path key={i} d={layer.d} fill={layer.color} />)}
    </Svg>
  );
}
