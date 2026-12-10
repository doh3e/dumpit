import { Pressable, StyleSheet, Text, View } from 'react-native';
import { doneMessage } from '../../brainDump/flow';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelButton from '../common/PixelButton';
import PixelFrame from '../common/PixelFrame';
import PixelMark from '../common/PixelMark';

/** 시안 dump_v1 B5 .phone .done: 위 44, 간격 16, 체크 상자 64 */
export const DONE = { top: 44, gap: 16, box: 64 } as const;

/** 시안 .tbtn: 밑줄 글자 단추(밑줄은 점선 색). 누르는 자리는 48dp다. */
export function TextButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { colors, fonts } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      onPress={disabled ? undefined : onPress}
      style={[styles.textButton, { opacity: disabled ? 0.5 : 1 }]}
    >
      {({ pressed }) => (
        <View style={{ backgroundColor: pressed ? colors.chip : 'transparent' }}>
          <Text style={[styles.textButtonLabel, { color: colors.fg, fontFamily: fonts.display }]}>{label}</Text>
          <View style={[styles.underline, { backgroundColor: colors.pxDot }]} />
        </View>
      )}
    </Pressable>
  );
}

type Props = {
  done: { tasks: number; ideas: number };
  onTasks: () => void;
  onIdeas: () => void;
  onReset: () => void;
};

/**
 * 완료(시안 B5). 결과 자리를 바꾸고 자동으로 넘기지 않는다(설계 §6).
 * 두 길은 세로로 쌓아 칸 너비를 다 쓴다 — 탭바가 없는 화면이라 이 두 길과 ←가 나가는 길의 전부다.
 */
export default function DumpDone({ done, onTasks, onIdeas, onReset }: Props) {
  const { colors, fonts } = useTheme();
  return (
    <View testID="dump-done" style={styles.done}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.boxWrap}>
        <PixelFrame
          color={colors.accentFill}
          drop={{ color: colors.accentDrop, height: 6 }}
          style={[styles.box, { backgroundColor: colors.accentSoft }]}
        >
          <PixelMark name="check" size={48} color={colors.onAccentSoft} />
        </PixelFrame>
      </View>
      <Text style={[styles.message, { color: colors.fg, fontFamily: fonts.displayBold }]}>{doneMessage(done)}</Text>
      <View style={styles.actions}>
        <PixelButton label="할 일 보기" onPress={onTasks} block />
        <PixelButton label="아이디어 보기" onPress={onIdeas} block secondary />
      </View>
      <TextButton label="새로 쏟아내기" onPress={onReset} />
    </View>
  );
}

const styles = StyleSheet.create({
  done: { marginTop: DONE.top, gap: DONE.gap, alignItems: 'center' },
  // 시안 .dck margin 2 2 8 — 받침(6)이 상자 아래로 나온다
  boxWrap: { paddingTop: 2, paddingHorizontal: 2, paddingBottom: 8 },
  box: { width: DONE.box, height: DONE.box, alignItems: 'center', justifyContent: 'center' },
  message: { fontSize: 17, lineHeight: 24, textAlign: 'center' },
  actions: { alignSelf: 'stretch', gap: 12 },
  textButton: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  textButtonLabel: { fontSize: 13, lineHeight: 20 },
  underline: { height: 1, marginTop: 2 },
});
