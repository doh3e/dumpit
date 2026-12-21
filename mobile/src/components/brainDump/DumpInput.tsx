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

export const INPUT_HINT = '할 일과 아이디어로 나뉘어 정리되며, 결과 화면에서 항목마다 바꿀 수 있어요.';
export const OVER_NOTICE = `${formatCount(DUMP_TEXT_LIMIT)}자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.`;
// 웹 DumpInput.jsx PLACEHOLDER와 같은 글이어야 한다.
export const PLACEHOLDER = [
  '떠오르는 대로 적어 보세요.',
  '',
  '예)',
  '내일 오전까지 기획서 초안 보내기',
  '금요일에 엄마 생신 선물 사기',
  '주말에 대청소',
  '여행 사진으로 블로그 연재를 해 보면 어떨까',
].join('\n');

type Props = {
  text: string;
  onTextChange: (text: string) => void;
  onSubmit: () => void;
  canAfford: boolean;
  /** 서버가 보내기를 거절한 까닭(한도·길이 초과) */
  serverNotice?: string | null;
};

/**
 * 브레인덤프 입력(시안 dump-foot-h1). 입력 칸은 비제어다 — 값을 되먹이면 한글 조합이 깨지므로 처음 글만 defaultValue로 넣고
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
      <PixelFrame color={colors.line} style={[styles.box, { backgroundColor: colors.card }]}>
        <TextInput
          defaultValue={initialText}
          onChangeText={onTextChange}
          multiline
          autoFocus
          textAlignVertical="top"
          accessibilityLabel="브레인덤프"
          placeholder={PLACEHOLDER}
          placeholderTextColor={colors.sub}
          selectionColor={colors.accent}
          style={[styles.input, { color: colors.fg, fontFamily: fonts.body }]}
        />
      </PixelFrame>
      <View style={styles.hintRow}>
        {notice ? (
          <Text style={[styles.hint, { color: colors.warnText, fontFamily: fonts.bodyBold }]}>{notice}</Text>
        ) : (
          <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>{INPUT_HINT}</Text>
        )}
        <Text
          accessibilityLabel={`${formatCount(length)}자, ${formatCount(DUMP_TEXT_LIMIT)}자까지`}
          style={[styles.count, { color: over ? colors.warnText : colors.sub, fontFamily: fonts.chrome }]}
        >
          {`${formatCount(length)}/${formatCount(DUMP_TEXT_LIMIT)}`}
        </Text>
      </View>
      <View style={styles.action}>
        <PixelButton
          label="정리하기"
          accessibilityLabel={`정리하기, AI ${AI_COSTS.BRAIN_DUMP}점 사용`}
          onPress={onSubmit}
          disabled={blocked}
          block
          size="lg"
          icon={(
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.costMark}>
              <PixelGlyph name="energy-sm" size={16} />
              <Text style={[styles.costText, { color: colors.onAccent, fontFamily: fonts.chrome }]}>{`${AI_COSTS.BRAIN_DUMP}점`}</Text>
            </View>
          )}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // 계단 테두리가 바깥 2dp로 그려지므로 여백 2로 칸 안에 둔다(시안 .box margin 2)
  box: { height: 420, margin: 2, padding: 16 },
  input: { flex: 1, padding: 0, fontSize: 14, lineHeight: 24.5 },
  // 시안 dump-foot-h1 .fa1: 안내 → 글자 수 16(웹 .dump-hint와 같다)
  hintRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginTop: 8 },
  hint: { flex: 1, fontSize: 12.5, lineHeight: 19 },
  count: { fontSize: 13, lineHeight: 20 },
  action: { marginTop: 16, marginHorizontal: 2 },
  costMark: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  costText: { fontSize: 12, lineHeight: 16 },
});
