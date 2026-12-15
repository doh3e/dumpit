import { Image, PixelRatio } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { SpriteEntry } from '../../shop/spriteRegistry';

type Props = { sprite: SpriteEntry; size: number; accessibilityLabel?: string };

export function SpriteImage({ sprite, size, accessibilityLabel }: Props) {
  const art = sprite.art;
  if (!art) {
    return <Image source={sprite.img} style={{ width: size, height: size }} resizeMode="contain" accessibilityLabel={accessibilityLabel} />;
  }

  // dp를 확대하는 대신 원본 도트의 양쪽 경계를 같은 물리 픽셀에 맞춘다.
  const pixels = PixelRatio.getPixelSizeForLayoutSize(size);
  const edge = (value: number) => Math.round(value * pixels / art.grid);
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${pixels} ${pixels}`}
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
    >
      {Object.entries(art.layers).map(([color, runs]) => (
        <Path
          key={color}
          fill={color}
          d={runs.map(([x, y, end]) => `M${edge(x)} ${edge(y)}H${edge(end)}V${edge(y + 1)}H${edge(x)}Z`).join('')}
        />
      ))}
    </Svg>
  );
}
