import { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, View } from 'react-native';
import type { SpriteEntry } from '../../shop/spriteRegistry';

type Props = { sprite: SpriteEntry; size: number };

export function PixelSprite({ sprite, size }: Props) {
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let active = true;
    let changed = false;
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      changed = true;
      if (active) setReduceMotion(enabled);
    });
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      // 늦은 최초 조회가 사용자의 더 최근 설정 변경을 덮어쓰지 않는다.
      if (active && !changed) setReduceMotion(enabled);
    }).catch(() => {});
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return (
    <SpriteFrame
      key={`${sprite.img}:${sprite.frames ?? 1}:${sprite.fps ?? 5}:${reduceMotion}`}
      sprite={sprite}
      size={size}
      reduceMotion={reduceMotion}
    />
  );
}

function SpriteFrame({ sprite, size, reduceMotion }: Props & { reduceMotion: boolean }) {
  const frames = sprite.frames ?? 1;
  const fps = sprite.fps ?? 5;
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (frames <= 1 || reduceMotion) return;
    const timer = setInterval(() => setFrame((current) => (current + 1) % frames), 1000 / fps);
    return () => clearInterval(timer);
  }, [frames, fps, reduceMotion]);

  if (sprite.cell && sprite.box) {
    const [left, top, right, bottom] = sprite.box;
    const width = right - left;
    const height = bottom - top;
    const fit = Math.min(size / width, size / height);
    // 확대는 정수 배율로 도트를 보존하고, 슬롯보다 큰 본체만 축소한다.
    const scale = fit >= 1 ? Math.floor(fit) : fit;
    const cellSize = sprite.cell * scale;
    return (
      <View style={[styles.slot, { width: size, height: size }]} accessibilityLabel={sprite.name}>
        <View style={[styles.clip, { width: width * scale, height: height * scale }]}>
          <Image
            source={sprite.img}
            style={{
              position: 'absolute',
              width: cellSize * frames,
              height: cellSize,
              left: -left * scale,
              top: -top * scale,
              transform: [{ translateX: -frame * cellSize }],
            }}
            resizeMode="stretch"
          />
        </View>
      </View>
    );
  }

  if (frames <= 1) {
    return <Image source={sprite.img} style={{ width: size, height: size }} resizeMode="contain" accessibilityLabel={sprite.name} />;
  }

  return (
    <View style={[styles.clip, { width: size, height: size }]} accessibilityLabel={sprite.name}>
      <Image
        source={sprite.img}
        style={{ width: size * frames, height: size, transform: [{ translateX: -frame * size }] }}
        resizeMode="stretch"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { alignItems: 'center', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
});
