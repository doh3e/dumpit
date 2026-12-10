import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { announce } from '../../a11y/announce';
import { AI_COSTS } from '../../tasks/constants';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import PixelFrame from '../common/PixelFrame';
import PixelGlyph from '../common/PixelGlyph';
import { NO_USAGE_NOTICE } from './DumpProcess';

// 서버 UnifiedDumpServiceImpl.MAX_TEXT_LENGTH·웹 DumpInput.jsx와 같아야 한다. 앞뒤 공백을 뺀 UTF-16 길이로 센다(String.prototype.trim).
export const DUMP_TEXT_LIMIT = 1500;

/** 천 단위 쉼표(웹 toLocaleString('en-US')과 같은 글). Hermes Intl에 기대지 않는다. */
function formatCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export const INPUT_HINT = '할 일은 대시보드 목록에, 아이디어는 아이디어 화면에 들어가요. 무엇으로 만들지는 정리한 뒤 항목마다 바꿀 수 있어요.';
export const OVER_NOTICE = `${formatCount(DUMP_TEXT_LIMIT)}자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.`;

type Props = {
  text: string;
  onTextChange: (text: string) => void;
  onSubmit: () => void;
  canAfford: boolean;
  /** 서버가 보내기를 거절한 까닭(한도·길이 초과) */
  serverNotice?: string | null;
};

/**
 * 쏟아내기 입력(시안 B1·B1-2). 입력 칸은 비제어다 — 값을 되먹이면 한글 조합이 깨지므로 처음 글만 defaultValue로 넣고
 * 바뀐 글은 onTextChange로 올려 보낸다. 넘친 글은 자르지 않는다(maxLength를 걸면 붙여 넣은 글이 조용히 잘린다).
 */
export default function DumpInput({ text, onTextChange, onSubmit, canAfford, serverNotice = null }: Props) {
  const { colors, fonts } = useTheme();
  const [initialText] = useState(text);
  const length = text.trim().length;
  const over = length > DUMP_TEXT_LIMIT;
  const blocked = over || !canAfford || length === 0;
  const alert = over ? OVER_NOTICE : serverNotice;
  const notice = alert ?? (canAfford ? null : NO_USAGE_NOTICE);

  // 한도를 넘는 순간과 서버가 거절한 까닭은 알린다(웹 role="alert").
  useEffect(() => {
    if (alert) announce(alert);
  }, [alert]);

  return (
    <View>
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.label, { color: colors.fg, fontFamily: fonts.displayBold }]}
      >
        쏟아내기
      </Text>
      <PixelFrame color={colors.line} style={[styles.box, { backgroundColor: colors.card }]}>
        <TextInput
          defaultValue={initialText}
          onChangeText={onTextChange}
          multiline
          autoFocus
          textAlignVertical="top"
          accessibilityLabel="쏟아내기"
          selectionColor={colors.accent}
          style={[styles.input, { color: colors.fg, fontFamily: fonts.body }]}
        />
      </PixelFrame>
      <Text
        accessibilityLabel={`${formatCount(length)}자, ${formatCount(DUMP_TEXT_LIMIT)}자까지`}
        style={[styles.count, { color: over ? colors.warnText : colors.sub, fontFamily: fonts.chrome }]}
      >
        {`${formatCount(length)}/${formatCount(DUMP_TEXT_LIMIT)}`}
      </Text>
      {notice ? (
        <Text style={[styles.hint, { color: colors.warnText, fontFamily: fonts.bodyBold }]}>{notice}</Text>
      ) : (
        <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>{INPUT_HINT}</Text>
      )}
      <View style={styles.actions}>
        <View
          accessible
          accessibilityLabel={`비용 ${AI_COSTS.BRAIN_DUMP}점`}
          style={[styles.cost, { backgroundColor: colors.chip }]}
        >
          <PixelGlyph name="energy" size={24} />
          <Text style={[styles.costText, { color: colors.fg, fontFamily: fonts.chrome }]}>{`${AI_COSTS.BRAIN_DUMP}점`}</Text>
        </View>
        <View style={styles.go}>
          <PixelButton
            label="정리하기"
            onPress={onSubmit}
            disabled={blocked}
            block
            icon={<PixelGlyph name="play" size={24} tone="mono" color={colors.onAccent} />}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 15, lineHeight: 22, marginBottom: 8 },
  // 계단 테두리가 바깥 2dp로 그려지므로 여백 2로 칸 안에 둔다(시안 .box margin 2)
  box: { height: 420, margin: 2, paddingVertical: 12, paddingHorizontal: 14 },
  input: { flex: 1, padding: 0, fontSize: 14, lineHeight: 24.5 },
  count: { marginTop: 8, fontSize: 13, lineHeight: 20, textAlign: 'right' },
  hint: { marginTop: 6, fontSize: 12.5, lineHeight: 19 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  cost: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 32, paddingLeft: 5, paddingRight: 9 },
  costText: { fontSize: 14, lineHeight: 20 },
  go: { flex: 1, marginHorizontal: 2 },
});
