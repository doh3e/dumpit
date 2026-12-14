import { useLocalSearchParams } from 'expo-router';
import { Fragment } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PixelDots from '../src/components/common/PixelDots';
import { PixelIcon } from '../src/components/common/PixelIcon';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import {
  AI_COST_ROWS,
  AI_DAILY_LIMIT,
  AI_RESET_NOTE,
  findHelpTopic,
} from '../src/help/helpContent';
import { useContentFrame } from '../src/layout/useContentFrame';
import { useTheme } from '../src/theme/useTheme';

/** 도움말 읽기 화면(misc_v2 D3 · 결정 12) */
export default function HelpViewScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const topic = findHelpTopic(typeof id === 'string' ? id : undefined);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="도움말" />

      <ScrollView contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 36 }]}>
        <View style={styles.titleRow}>
          <PixelIcon name={topic.icon} size={22} />
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}
          >
            {topic.title}
          </Text>
        </View>

        <PixelDots />

        <View style={styles.paragraphs}>
          {topic.body.map((paragraph) => (
            <Text
              key={paragraph}
              style={[styles.paragraph, { color: colors.fg, fontFamily: fonts.body }]}
            >
              {paragraph}
            </Text>
          ))}
        </View>

        {topic.id === 'ai' ? (
          <View style={styles.tableSection}>
            <Text style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              일일 AI 사용량 안내
            </Text>

            <View style={[styles.limitBar, { backgroundColor: colors.chip }]}>
              <PixelIcon name="token" size={16} />
              <Text style={[styles.limitLabel, { color: colors.fg, fontFamily: fonts.bodyBold }]}>
                {AI_DAILY_LIMIT.label}
              </Text>
              <Text style={[styles.limitCost, { color: colors.fg, fontFamily: fonts.chrome }]}>
                {AI_DAILY_LIMIT.cost}
              </Text>
            </View>

            <View style={styles.costList}>
              {AI_COST_ROWS.map((row, idx) => (
                <Fragment key={row.label}>
                  {idx > 0 ? <PixelDots /> : null}
                  <View style={styles.costRow}>
                    <Text style={[styles.costLabel, { color: colors.fg, fontFamily: fonts.body }]}>
                      {row.label}
                    </Text>
                    <Text style={[styles.costValue, { color: colors.fg, fontFamily: fonts.chrome }]}>
                      {row.cost}
                    </Text>
                  </View>
                </Fragment>
              ))}
              <PixelDots />
            </View>

            <Text style={[styles.footnote, { color: colors.sub, fontFamily: fonts.body }]}>
              {AI_RESET_NOTE}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, gap: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 19, lineHeight: 27, flex: 1, flexShrink: 1 },
  paragraphs: { gap: 10 },
  paragraph: { fontSize: 14, lineHeight: 22 },
  tableSection: { marginTop: 8, gap: 10 },
  sectionTitle: { fontSize: 15, lineHeight: 22 },
  limitBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 10,
    borderRadius: 0,
  },
  limitLabel: { flex: 1, fontSize: 14, lineHeight: 20 },
  limitCost: { fontSize: 14, lineHeight: 20 },
  costList: { gap: 0 },
  costRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 40,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  costLabel: { flex: 1, fontSize: 13.5, lineHeight: 20 },
  costValue: { fontSize: 13.5, lineHeight: 20 },
  footnote: { fontSize: 12.5, lineHeight: 18 },
});
