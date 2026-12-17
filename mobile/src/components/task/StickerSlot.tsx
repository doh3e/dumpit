import { useCallback, useEffect, useRef, type Ref } from 'react';
import { AccessibilityInfo, findNodeHandle, PixelRatio, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { STICKER_SPRITES } from '../../tasks/stickers';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import { crispDp } from '../common/PixelGlyph';
import { SpriteImage } from '../shop/SpriteImage';

type Props = {
  current: string | null;
  open: boolean;
  onToggle: () => void;
  disabled?: boolean;
  ref?: Ref<View>;
};

const BOX = 44;
const RING_GRID = 17;
// 웹 frontend/src/components/sticker/StickerSlot.jsx SlotRing(시안 sticker-slot-i2.html #slot)과 같은 도트여야 한다
const RING_PATH =
  'M1 7h1v1h-1zM2 5h1v1h-1zM4 3h1v1h-1zM6 2h1v1h-1zM8 1h1v1h-1zM10 2h1v1h-1zM12 3h1v1h-1zM14 5h1v1h-1z'
  + 'M15 7h1v1h-1zM15 9h1v1h-1zM14 11h1v1h-1zM12 13h1v1h-1zM10 14h1v1h-1zM8 15h1v1h-1zM6 14h1v1h-1z'
  + 'M4 13h1v1h-1zM2 11h1v1h-1zM1 9h1v1h-1z';
const PLUS_PATH = 'M6 8h5v1h-5zM8 6h1v5h-1z';
const DISABLED_OPACITY = 0.5;

function SlotRing({ color }: { color: string }) {
  const dp = crispDp(RING_GRID * 2, RING_GRID, PixelRatio.get());
  return (
    <Svg
      width={dp}
      height={dp}
      viewBox={`0 0 ${RING_GRID} ${RING_GRID}`}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path d={RING_PATH + PLUS_PATH} fill={color} />
    </Svg>
  );
}

/**
 * 고르거나 떼서 목록을 접으면 TalkBack 초점이 사라진 칸·링크에 남는다 — 슬롯으로 되돌린다(웹과 같음).
 * 목록이 빠지고 다시 그려진 뒤 옮기도록 useSheetFocus와 같은 50ms를 둔다.
 */
export function useStickerSlotFocus() {
  const slotRef = useRef<View>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const focusSlot = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      const tag = slotRef.current ? findNodeHandle(slotRef.current) : null;
      if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
    }, 50);
  }, []);

  return { slotRef, focusSlot };
}

/** 제목 오른쪽 스티커 자리(스펙 §5.3). 펼침 상태는 부모가 갖고, 목록은 부모가 제목 아래에 StickerTray로 둔다 */
export function StickerSlot({ current, open, onToggle, disabled = false, ref }: Props) {
  const { colors } = useTheme();
  const sprite = current ? STICKER_SPRITES[current] : undefined;
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={sprite ? `부착된 스티커: ${sprite.name}` : '스티커 붙이기'}
      accessibilityState={{ expanded: open, disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onToggle}
      style={[styles.target, disabled && styles.disabled]}
    >
      {({ pressed }) => (
        <View
          testID="sticker-slot-box"
          style={[
            styles.box,
            { backgroundColor: open ? colors.accentSoft : pressed && !disabled ? colors.chip : 'transparent' },
          ]}
        >
          {sprite ? (
            <SpriteImage sprite={sprite} size={32} />
          ) : (
            <SlotRing color={open ? colors.onAccentSoft : colors.sub} />
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 보이는 44 상자의 가장자리가 줄 끝 선·제목과의 간격(16)에 오도록 누르는 48의 남는 폭을 양옆에서 겹친다
  target: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    marginHorizontal: -(MIN_TOUCH - BOX) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: DISABLED_OPACITY },
  box: { width: BOX, height: BOX, alignItems: 'center', justifyContent: 'center' },
});
