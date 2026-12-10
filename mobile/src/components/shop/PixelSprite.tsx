import { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, View } from 'react-native';
import type { SpriteEntry } from '../../shop/spriteRegistry';

type Props = {
  sprite: SpriteEntry;
  size: number;
  /** 프레임 시트를 첫 칸에 멈춘다(브레인덤프 행성은 진행 중일 때만 움직인다) */
  paused?: boolean;
};

export function PixelSprite({ sprite, size, paused = false }: Props) {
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

  const still = reduceMotion || paused;
  return (
    <SpriteFrame
      key={`${sprite.img}:${sprite.frames ?? 1}:${sprite.fps ?? 5}:${still}`}
      sprite={sprite}
      size={size}
      reduceMotion={still}
    />
  );
}

function SpriteFrame({ sprite, size, reduceMotion }: Omit<Props, 'paused'> & { reduceMotion: boolean }) {
  const frames = sprite.frames ?? 1;
  const fps = sprite.fps ?? 5;
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (frames <= 1 || reduceMotion) return;
    const timer = setInterval(() => setFrame((current) => (current + 1) % frames), 1000 / fps);
    return () => clearInterval(timer);
  }, [frames, fps, reduceMotion]);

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
  clip: { overflow: 'hidden' },
});
