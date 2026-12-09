import { Fragment, useEffect, useRef } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, Text, View, findNodeHandle } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import type { PixelIconName } from '../../assets/pixel/icons.generated';
import { useTheme } from '../../theme/useTheme';
import PixelDots from '../common/PixelDots';
import PixelFrame from '../common/PixelFrame';
import PixelGlyph from '../common/PixelGlyph';

export type CommandItem = { key: string; icon: PixelIconName; title: string; description: string; onPress: () => void };

type Props = {
  open: boolean;
  onClose: () => void;
  items: CommandItem[];
  /** 겹의 아래 끝 = 탭바 줄 높이(+ 실행 중 하단 줄) + 아래 안전 영역. 탭바(＋)와 줄은 덮지 않는다 */
  bottom: number;
};

const WIDTH = 250;
const TAIL_TOP = { width: 12, height: 2 };
const TAIL_TIP = { width: 6, height: 4 };

export function CommandWindow({ open, onClose, items, bottom }: Props) {
  const { colors, fonts } = useTheme();
  const firstRef = useRef<View>(null);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    // 열자마자 닫히면 사라진 줄로 포커스를 옮기지 않도록 타이머를 지운다
    const timer = setTimeout(() => {
      const tag = firstRef.current ? findNodeHandle(firstRef.current) : null;
      if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
    }, 50);
    return () => clearTimeout(timer);
  }, [open]);

  if (!open) return null;

  return (
    <Animated.View
      testID="command-layer"
      entering={FadeIn.duration(120)}
      exiting={FadeOut.duration(100)}
      style={[styles.layer, { bottom }]}
      accessibilityViewIsModal
    >
      {/* 겹을 줄 뒤에 렌더해야 TalkBack이 줄 셋 다음 "닫기"를 읽는다. 보이는 쌓임은 zIndex로 창이 위 */}
      <View testID="command-window" style={styles.window}>
        <PixelFrame
          color={colors.pxLine}
          drop={{ color: colors.pxLine, height: 6, opacity: 0.25 }}
          style={{ backgroundColor: colors.card, paddingVertical: 4 }}
        >
          {items.map((item, i) => (
            <Fragment key={item.key}>
              {i > 0 ? <PixelDots color={colors.pxDot} /> : null}
              <Pressable
                ref={i === 0 ? firstRef : undefined}
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                accessibilityHint={item.description}
                style={({ pressed }) => [styles.row, pressed ? { backgroundColor: colors.accentSoft } : null]}
              >
                {({ pressed }) => (
                  <>
                    <PixelGlyph name={item.icon} size={24} color={colors.fg} />
                    <View style={styles.text}>
                      <Text style={[styles.title, { fontFamily: fonts.displayBold, color: pressed ? colors.onAccentSoft : colors.fg }]}>
                        {item.title}
                      </Text>
                      <Text style={[styles.desc, { fontFamily: fonts.body, color: pressed ? colors.onAccentSoft : colors.sub }]}>
                        {item.description}
                      </Text>
                    </View>
                  </>
                )}
              </Pressable>
            </Fragment>
          ))}
        </PixelFrame>
        <View
          testID="command-tail-top"
          pointerEvents="none"
          style={[styles.tail, TAIL_TOP, { bottom: -4, left: (WIDTH - TAIL_TOP.width) / 2, backgroundColor: colors.pxLine }]}
        />
        <View
          testID="command-tail-tip"
          pointerEvents="none"
          style={[styles.tail, TAIL_TIP, { bottom: -8, left: (WIDTH - TAIL_TIP.width) / 2, backgroundColor: colors.pxLine }]}
        />
      </View>
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="닫기"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.edge, opacity: 0.45 }]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0 },
  window: { position: 'absolute', bottom: 14, width: WIDTH, alignSelf: 'center', zIndex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14, minHeight: 48 },
  text: { flex: 1 },
  title: { fontSize: 15, lineHeight: 20 },
  desc: { fontSize: 11.5, lineHeight: 16 },
  tail: { position: 'absolute' },
});
