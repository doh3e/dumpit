import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DeadlineMode } from '../../brainDump/items';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import { TAB } from '../common/TabStrip';
import { DateTimeField } from '../task/DateTimeField';

// 브레인덤프 결과에는 AI 모드가 없다 — AI가 이미 뽑은 마감을 사람이 고치는 자리다(설계 §6, 웹 DeadlineModeField modes)
const MODES: { value: DeadlineMode; label: string; help: string | null }[] = [
  { value: 'TODAY', label: '오늘까지', help: '오늘 밤 11시 59분 마감으로 만들어요.' },
  { value: 'NONE', label: '언젠가', help: '기한 없는 일로 만들어요.' },
  { value: 'CUSTOM', label: '직접 입력', help: null },
];

type Props = {
  mode: DeadlineMode;
  onModeChange: (mode: DeadlineMode) => void;
  /** 항목 형식 YYYY-MM-DDTHH:mm:ss */
  deadline: string | null;
  onDeadlineChange: (deadline: string | null) => void;
  minimumDate?: Date;
  /** 확정 중 — 흐름이 결과 단계가 아니면 편집을 버리므로 칸과 일시 선택을 막는다 */
  disabled?: boolean;
};

/**
 * 결과 편집의 마감 칸(시안 dump_v1 B3-2·B4). 칸 이름 "마감"은 부르는 쪽 격자가 그린다.
 * 펼친 항목은 카테고리 색 바탕이라 도움말을 sub 대신 fg로 쓴다(U37).
 */
export default function DeadlineModeRow({
  mode, onModeChange, deadline, onDeadlineChange, minimumDate, disabled = false,
}: Props) {
  const { colors, fonts } = useTheme();
  const help = MODES.find((m) => m.value === mode)?.help ?? null;
  return (
    <View style={styles.row}>
      <View accessibilityRole="radiogroup" accessibilityLabel="마감" style={styles.strip}>
        <View pointerEvents="none" style={[styles.band, { backgroundColor: colors.chip }]} />
        {MODES.map((m) => {
          const selected = m.value === mode;
          return (
            <Pressable
              key={m.value}
              accessibilityRole="radio"
              accessibilityLabel={m.label}
              accessibilityState={{ selected, disabled }}
              onPress={disabled ? undefined : () => onModeChange(m.value)}
              style={styles.chip}
            >
              <View
                testID={`deadline-mode-${m.value}`}
                style={[styles.visual, { backgroundColor: selected ? colors.accentSoft : 'transparent' }]}
              >
                <Text
                  style={[
                    styles.chipText,
                    {
                      color: selected ? colors.onAccentSoft : colors.fg,
                      fontFamily: selected ? fonts.displayBold : fonts.display,
                    },
                  ]}
                >
                  {m.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {mode === 'CUSTOM' ? (
        <View style={styles.custom}>
          <DateTimeField
            value={deadline}
            onChange={(value) => onDeadlineChange(value ? `${value}:00` : null)}
            minimumDate={minimumDate}
            placeholder="마감 일시 선택"
            disabled={disabled}
          />
        </View>
      ) : help ? (
        <Text style={[styles.help, { color: colors.fg, fontFamily: fonts.body }]}>{help}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  // 탭 규격(TabStrip TAB) 띠. 값 고르기라 TabStrip(tab) 대신 radio로 둔다. 누르는 자리는 띠 바깥까지 48dp
  strip: { flexDirection: 'row', height: MIN_TOUCH, alignItems: 'center', paddingHorizontal: 2, gap: 2 },
  band: { position: 'absolute', left: 0, right: 0, top: (MIN_TOUCH - TAB.band) / 2, height: TAB.band },
  chip: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' },
  visual: { paddingVertical: TAB.padV, paddingHorizontal: TAB.padH, alignItems: 'center' },
  chipText: { fontSize: TAB.fontSize, lineHeight: TAB.lineHeight },
  custom: { flexGrow: 1, flexBasis: 160 },
  help: { fontSize: 12, lineHeight: 18 },
});
