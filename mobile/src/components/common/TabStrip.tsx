import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH, MIN_TOUCH_TIGHT } from './hit';

/** 탭 규격(스펙 §6.1): 36 띠, Galmuri 14/20, 고른 칸 안쪽 4·8. 손으로 그린 토글(KindToggle·DeadlineModeRow)도 이 값을 쓴다 */
export const TAB = { band: 36, fontSize: 14, lineHeight: 20, padV: 4, padH: 8 } as const;

/** 탭이 완전히 보이면 null, 아니면 가장 가까운 쪽 가장자리에 맞춘 x */
export function nearestScrollX(x: number, width: number, offset: number, viewport: number): number | null {
  if (x < offset) return Math.max(0, x);
  if (x + width > offset + viewport) return Math.max(0, x + width - viewport);
  return null;
}

type Props<T extends string> = {
  tabs: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  disabled?: boolean;
};

// 바깥 스크롤러가 48dp를 갖고 탭 Pressable이 그 높이를 그대로 쓴다(hitSlop은 스크롤러가 자른다). 36dp 띠는 뒤 배경이다.
// 좁은 폭·큰 글자에서는 띠 안에서 가로로 스크롤한다.
export default function TabStrip<T extends string>({ tabs, value, onChange, label, disabled = false }: Props<T>) {
  const { colors, fonts } = useTheme();
  const scroller = useRef<ScrollView>(null);
  const boxes = useRef(new Map<string, { x: number; width: number }>());
  const viewport = useRef(0);
  const offset = useRef(0);
  const current = useRef(value);

  // 측정이 끝난 뒤(첫 마운트 포함)와 값이 바뀔 때 선택 탭을 가장 가까운 쪽으로 최소만큼 보이게 한다.
  const reveal = () => {
    const box = boxes.current.get(current.current);
    if (!box || viewport.current <= 0) return;
    const x = nearestScrollX(box.x, box.width, offset.current, viewport.current);
    if (x != null) {
      offset.current = x;
      scroller.current?.scrollTo({ x, animated: true });
    }
  };

  useEffect(() => {
    current.current = value;
    reveal();
  }, [value]);

  return (
    <ScrollView
      ref={scroller}
      testID="tab-scroller"
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      scrollEventThrottle={16}
      onScroll={(e) => { offset.current = e.nativeEvent.contentOffset.x; }}
      onLayout={(e) => { viewport.current = e.nativeEvent.layout.width; reveal(); }}
      style={styles.scroller}
      contentContainerStyle={styles.content}
    >
      <View testID="tab-band" pointerEvents="none" style={[styles.band, { backgroundColor: colors.chip }]} />
      {tabs.map((t) => {
        const selected = t.id === value;
        return (
          <Pressable
            key={t.id}
            disabled={disabled}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected, disabled }}
            onPress={disabled ? undefined : () => onChange(t.id)}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              boxes.current.set(t.id, { x, width });
              if (t.id === current.current) reveal();
            }}
            style={[styles.tab, disabled && styles.disabled]}
          >
            <View
              testID={`tab-visual-${t.id}`}
              style={[styles.visual, { backgroundColor: selected ? colors.accentSoft : 'transparent' }]}
            >
              <Text
                style={{
                  fontFamily: selected ? fonts.displayBold : fonts.display,
                  fontSize: TAB.fontSize,
                  lineHeight: TAB.lineHeight,
                  color: selected ? colors.onAccentSoft : colors.subOnChip,
                }}
              >
                {t.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroller: { height: MIN_TOUCH, flexGrow: 0 },
  content: { minWidth: '100%', height: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  band: { position: 'absolute', left: 0, right: 0, top: (MIN_TOUCH - TAB.band) / 2, height: TAB.band },
  tab: { minWidth: MIN_TOUCH_TIGHT, minHeight: MIN_TOUCH, justifyContent: 'center', marginRight: 2 },
  disabled: { opacity: 0.5 },
  visual: { paddingVertical: TAB.padV, paddingHorizontal: TAB.padH, alignItems: 'center' },
});
