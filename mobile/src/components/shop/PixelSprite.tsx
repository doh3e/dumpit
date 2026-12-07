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
      key={`${sprite.img}:${sprite.frames ?? 1}:${sprite.fps ?? 5}:${reduceMotion}:${sprite.frameImages?.join(',') ?? ''}`}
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
    if (sprite.frameImages) {
      return (
        <View style={[styles.slot, { width: size, height: size }]} accessibilityLabel={sprite.name}>
          <LoadedPetFrame source={sprite.frameImages[frame]} width={width * scale} height={height * scale} />
        </View>
      );
    }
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

type FrameSlot = { source: number; loaded: boolean; failed: boolean; request: number };
type FrameBuffer = { slots: readonly [FrameSlot, FrameSlot?]; visible: number; requested: number; request: number };

function LoadedPetFrame({ source, width, height }: { source: number; width: number; height: number }) {
  const [buffer, setBuffer] = useState<FrameBuffer>(() => ({
    slots: [{ source, loaded: false, failed: false, request: 0 }], visible: 0, requested: source, request: 0,
  }));

  if (buffer.requested !== source) {
    const existing = buffer.slots.findIndex((slot) => slot?.source === source);
    if (existing >= 0 && !buffer.slots[existing]?.failed) {
      setBuffer({ ...buffer, requested: source, visible: buffer.slots[existing]?.loaded ? existing : buffer.visible });
    } else {
      const request = buffer.request + 1;
      const next = { source, loaded: false, failed: false, request };
      const slots: FrameBuffer['slots'] = buffer.visible === 0
        ? [buffer.slots[0], next]
        : [next, buffer.slots[1]];
      setBuffer({ ...buffer, slots, requested: source, request });
    }
  }

  return (
    <View style={[styles.clip, { width, height }]}>
      {buffer.slots.map((slot, index) => slot && (
        <Image
          key={`${index}:${slot.request}`}
          source={slot.source}
          style={{ position: 'absolute', width, height, opacity: index === buffer.visible ? 1 : 0 }}
          resizeMode="stretch"
          // 상한이 제한된 파생 프레임만 디코드 재샘플링을 끈다.
          resizeMethod="none"
          fadeDuration={0}
          onLoad={() => setBuffer((current) => {
            // 같은 소스를 다시 요청해도 제거된 네이티브 이미지의 늦은 로드는 무시한다.
            const currentSlot = current.slots[index];
            if (currentSlot?.request !== slot.request || currentSlot.loaded || currentSlot.failed) return current;
            const loaded = { ...slot, loaded: true };
            const slots: FrameBuffer['slots'] = index === 0
              ? [loaded, current.slots[1]]
              : [current.slots[0], loaded];
            return { ...current, slots, visible: current.requested === slot.source ? index : current.visible };
          })}
          onError={() => setBuffer((current) => {
            const currentSlot = current.slots[index];
            if (currentSlot?.request !== slot.request || currentSlot.loaded || currentSlot.failed) return current;
            const failed = { ...slot, failed: true };
            const slots: FrameBuffer['slots'] = index === 0
              ? [failed, current.slots[1]]
              : [current.slots[0], failed];
            // 재시도는 다음 프레임 차례에만 진행해 오류 이벤트가 반복 요청을 만들지 않는다.
            return { ...current, slots };
          })}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { alignItems: 'center', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
});
