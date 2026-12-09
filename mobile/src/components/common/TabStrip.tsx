import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH, MIN_TOUCH_TIGHT } from './hit';

const BAND = 36;

type Props<T extends string> = {
  tabs: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
};

// 바깥 스크롤러가 48dp를 갖고 탭 Pressable이 그 높이를 그대로 쓴다(hitSlop은 스크롤러가 자른다). 36dp 띠는 뒤 배경이다.
// 좁은 폭·큰 글자에서는 띠 안에서 가로로 스크롤한다.
export default function TabStrip<T extends string>({ tabs, value, onChange, label }: Props<T>) {
  const { colors, fonts } = useTheme();
  const scroller = useRef<ScrollView>(null);
  const xs = useRef(new Map<string, number>());
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const x = xs.current.get(value);
    if (x != null) scroller.current?.scrollTo({ x: Math.max(0, x - MIN_TOUCH), animated: true });
  }, [value]);

  return (
    <ScrollView
      ref={scroller}
      testID="tab-scroller"
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={styles.scroller}
      contentContainerStyle={styles.content}
    >
      <View testID="tab-band" pointerEvents="none" style={[styles.band, { backgroundColor: colors.chip }]} />
      {tabs.map((t) => {
        const selected = t.id === value;
        return (
          <Pressable
            key={t.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(t.id)}
            onLayout={(e) => xs.current.set(t.id, e.nativeEvent.layout.x)}
            style={styles.tab}
          >
            <View
              testID={`tab-visual-${t.id}`}
              style={[styles.visual, { backgroundColor: selected ? colors.accentSoft : 'transparent' }]}
            >
              <Text
                style={{
                  fontFamily: selected ? fonts.displayBold : fonts.display,
                  fontSize: 13,
                  lineHeight: 17,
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
  band: { position: 'absolute', left: 0, right: 0, top: (MIN_TOUCH - BAND) / 2, height: BAND },
  tab: { minWidth: MIN_TOUCH_TIGHT, minHeight: MIN_TOUCH, justifyContent: 'center', marginRight: 2 },
  visual: { paddingVertical: 4, paddingHorizontal: 9, alignItems: 'center' },
});
