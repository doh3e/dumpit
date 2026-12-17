import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import TextLink from './TextLink';

type Props = {
  onClear: () => void;
  testID?: string;
};

/**
 * 임시저장 복구 알림 띠(설계 §5 · draft_guard_v1 기준).
 * 창 맨 위 옅은 바탕 띠 한 줄 "임시저장한 내용을 불러왔어요." + '지우기'.
 */
export function DraftRestoredStrip({ onClear, testID = 'draft-restored-strip' }: Props) {
  const { colors, fonts } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.strip, { backgroundColor: colors.chip }]}
    >
      <Text style={[styles.message, { color: colors.fg, fontFamily: fonts.body }]}>
        임시저장한 내용을 불러왔어요.
      </Text>
      <TextLink label="지우기" accessibilityLabel="임시저장 지우기" onPress={onClear} style={styles.clear} />
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 4,
    borderRadius: 0,
  },
  message: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    paddingVertical: 8,
  },
  clear: { alignSelf: 'center' },
});
