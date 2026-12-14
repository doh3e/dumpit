import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AiUsage } from '../../api/types';
import { useTheme } from '../../theme/useTheme';
import PixelGlyph from '../common/PixelGlyph';
import { useToast } from '../common/ToastProvider';

/** 앱바 에너지 — 화면엔 남은 양 숫자만, "AI"는 접근성 이름에만 둔다 */
export function AiBadge({ usage }: { usage: AiUsage | undefined }) {
  const { colors, fonts } = useTheme();
  const toast = useToast();

  if (!usage) {
    return (
      <View accessible accessibilityLabel="AI 사용량 확인 중" style={styles.target}>
        <PixelGlyph name="energy" size={24} />
        <Text numberOfLines={1} style={[styles.text, { color: colors.sub, fontFamily: fonts.chrome }]}>--</Text>
      </View>
    );
  }

  // 대표색은 테마마다 달라 경고 의미가 없어 위험색 고정
  const toneText = usage.remaining >= 50 ? colors.fg : usage.remaining >= 10 ? colors.warnText : colors.dangerText;

  return (
    <Pressable
      onPress={() => toast.show(`오늘 AI ${usage.used}/${usage.limit}점 사용 · 자정에 초기화돼요`)}
      accessibilityRole="button"
      accessibilityLabel={`AI 사용량 ${usage.remaining}/${usage.limit}`}
      style={styles.target}
    >
      <PixelGlyph name="energy" size={24} />
      <Text numberOfLines={1} style={[styles.text, { color: toneText, fontFamily: fonts.chrome }]}>{usage.remaining}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    height: 48, minWidth: 48,
    flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center',
  },
  text: { fontSize: 13, lineHeight: 20 },
});
