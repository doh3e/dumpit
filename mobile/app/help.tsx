import { router, type Href } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MIN_TOUCH } from '../src/components/common/hit';
import PixelDots from '../src/components/common/PixelDots';
import { PixelIcon } from '../src/components/common/PixelIcon';
import PixelMark from '../src/components/common/PixelMark';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { HELP_TOPICS } from '../src/help/helpContent';
import { useContentFrame } from '../src/layout/useContentFrame';
import { useTheme } from '../src/theme/useTheme';

/** 도움말 목록(misc_v2 D1·D3 · tour_v1 C1 · 결정 12) — 둘러보기 다시 보기 띠 + 6개 점선 행 */
export default function HelpScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();

  const replayTour = () => {
    router.dismissTo('/(tabs)?tour=1' as Href);
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="도움말" />

      <ScrollView contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 32 }]}>
        <Pressable
          testID="help-replay-tour"
          onPress={replayTour}
          accessibilityRole="button"
          accessibilityLabel="화면 둘러보기 다시 보기"
          style={({ pressed }) => [
            styles.replayStrip,
            { backgroundColor: pressed ? colors.accentSoft : colors.chip },
          ]}
        >
          <PixelIcon name="eye" size={20} />
          <Text style={[styles.replayText, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            화면 둘러보기 다시 보기
          </Text>
          <PixelMark name="chevron" size={12} color={colors.subOnChip} rotate={270} />
        </Pressable>

        <View style={styles.listWrap}>
          <PixelDots />
          {HELP_TOPICS.map((topic, idx) => (
            <Fragment key={topic.id}>
              {idx > 0 ? <PixelDots /> : null}
              <Pressable
                onPress={() => router.push({ pathname: '/help-view', params: { id: topic.id } } as Href)}
                accessibilityRole="button"
                accessibilityLabel={topic.title}
                style={({ pressed }) => [
                  styles.row,
                  { backgroundColor: pressed ? colors.chip : 'transparent' },
                ]}
              >
                <PixelIcon name={topic.icon} size={20} />
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                    {topic.title}
                  </Text>
                  <Text numberOfLines={1} style={[styles.rowSummary, { color: colors.sub, fontFamily: fonts.body }]}>
                    {topic.summary}
                  </Text>
                </View>
                <PixelMark name="chevron" size={12} color={colors.sub} rotate={270} />
              </Pressable>
            </Fragment>
          ))}
          <PixelDots />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, gap: 24 },
  replayStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 0,
  },
  replayText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
  },
  listWrap: { gap: 0 },
  // R1: 두 줄 20 + 4 + 16 + 8·2 = 56 상자를 위아래 1씩 구분선에 겹쳐 54(+ 구분선 2 = 56)
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 56,
    paddingVertical: 8,
    marginVertical: -1, // spacing-ok: R1 — 위 계산
    paddingHorizontal: 4,
    borderRadius: 0,
  },
  rowText: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { fontSize: 15, lineHeight: 20 },
  rowSummary: { fontSize: 12.5, lineHeight: 16 },
});
