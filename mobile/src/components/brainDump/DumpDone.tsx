import { StyleSheet, Text, View } from 'react-native';
import { doneMessage } from '../../brainDump/flow';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import PixelFrame from '../common/PixelFrame';
import PixelMark from '../common/PixelMark';
import TextLink from '../common/TextLink';

/** 시안 dump_v1 B5 .phone .done: 위 48, 간격 16, 체크 상자 64 */
export const DONE = { top: 48, gap: 16, box: 64 } as const;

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
        <PixelButton label="할 일 보기" onPress={onTasks} block size="lg" />
        <PixelButton label="아이디어 보기" onPress={onIdeas} block secondary size="lg" />
      </View>
      <TextLink label="새로 쓰기" onPress={onReset} style={styles.again} />
    </View>
  );
}

const styles = StyleSheet.create({
  done: { marginTop: DONE.top, gap: DONE.gap, alignItems: 'center' },
  // 시안 .dck margin 2 2 8 — 받침(6)이 상자 아래로 나온다
  boxWrap: { paddingTop: 2, paddingHorizontal: 2, paddingBottom: 8 },
  box: { width: DONE.box, height: DONE.box, alignItems: 'center', justifyContent: 'center' },
  message: { fontSize: 17, lineHeight: 24, textAlign: 'center' },
  // 큰 주 버튼은 누르는 48이 보이는 48과 같아 gap이 곧 보이는 간격이다(웹 .dump-acts 16)
  actions: { alignSelf: 'stretch', gap: 16 },
  again: { alignSelf: 'center' },
});
