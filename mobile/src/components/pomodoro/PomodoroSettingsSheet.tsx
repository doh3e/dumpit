import { type BottomSheetModal } from '@gorhom/bottom-sheet';
import { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { clampSettings, type PomodoroSettings } from '../../pomodoro/engine';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import PixelFrame from '../common/PixelFrame';
import { PixelSheet } from '../common/PixelSheet';

type Props = {
  initial: PomodoroSettings;
  onApply: (s: PomodoroSettings) => void;
};

type RowProps = {
  label: string;
  value: number;
  display?: string;
  onDelta: (d: number) => void;
};

function sameSettings(left: PomodoroSettings, right: PomodoroSettings): boolean {
  return left.focusMin === right.focusMin
    && left.breakMin === right.breakMin
    && left.longBreakMin === right.longBreakMin
    && left.longBreakEvery === right.longBreakEvery
    && left.setsTarget === right.setsTarget;
}

function StepperRow({ label, value, display, onDelta }: RowProps) {
  const { colors, fonts } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, { color: colors.fg, fontFamily: fonts.body }]}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable
          onPress={() => onDelta(-1)}
          accessibilityRole="button"
          accessibilityLabel={`${label} 줄이기`}
          style={styles.stepTarget}
        >
          {({ pressed }) => (
            <PixelFrame
              color={colors.pxLine}
              style={[styles.stepBox, { backgroundColor: pressed ? colors.chip : colors.card }]}
            >
              <Text style={[styles.stepText, { color: colors.fg, fontFamily: fonts.chrome }]}>−</Text>
            </PixelFrame>
          )}
        </Pressable>
        <View style={[styles.valueField, { backgroundColor: colors.bg, borderBottomColor: colors.sub }]}>
          <Text style={[styles.value, { color: colors.fg, fontFamily: fonts.chrome }]}>{display ?? value}</Text>
        </View>
        <Pressable
          onPress={() => onDelta(1)}
          accessibilityRole="button"
          accessibilityLabel={`${label} 늘리기`}
          style={styles.stepTarget}
        >
          {({ pressed }) => (
            <PixelFrame
              color={colors.pxLine}
              style={[styles.stepBox, { backgroundColor: pressed ? colors.chip : colors.card }]}
            >
              <Text style={[styles.stepText, { color: colors.fg, fontFamily: fonts.chrome }]}>＋</Text>
            </PixelFrame>
          )}
        </Pressable>
      </View>
    </View>
  );
}

/** 뽀모도로 설정 도트 시트 — 실행 중에는 열지 않는다(설정 변경 = 리셋 후 재시작 정책) */
export const PomodoroSettingsSheet = forwardRef<BottomSheetModal, Props>(
  function PomodoroSettingsSheet({ initial, onApply }, ref) {
    const [draftState, setDraftState] = useState(() => ({ initial, draft: initial }));
    if (!sameSettings(draftState.initial, initial)) {
      setDraftState({ initial, draft: initial });
    }
    const draft = draftState.draft;

    const patch = (p: Partial<PomodoroSettings>) => {
      setDraftState((current) => ({
        ...current,
        draft: clampSettings({ ...current.draft, ...p }),
      }));
    };

    // 5분 단위 눈금 스냅 — 최소값(1)에서 올릴 때 1→6→11로 어긋나지 않게 (1→5→10…)
    const step5 = (value: number, direction: number) =>
      direction > 0 ? (Math.floor(value / 5) + 1) * 5 : (Math.ceil(value / 5) - 1) * 5;

    return (
      <PixelSheet
        ref={ref}
        title="타이머 설정"
        closeLabel="타이머 설정 닫기"
        contentPad={20}
        contentStyle={styles.body}
        onDismiss={() => setDraftState({ initial, draft: initial })}
      >
        <StepperRow label="집중 (분)" value={draft.focusMin} onDelta={(d) => patch({ focusMin: step5(draft.focusMin, d) })} />
        <PixelDots />
        <StepperRow label="휴식 (분)" value={draft.breakMin} onDelta={(d) => patch({ breakMin: draft.breakMin + d })} />
        <PixelDots />
        <StepperRow
          label="세트 수"
          value={draft.setsTarget}
          display={draft.setsTarget === 0 ? '∞' : String(draft.setsTarget)}
          onDelta={(d) => patch({ setsTarget: draft.setsTarget + d })}
        />
        {draft.setsTarget !== 1 && (
          <>
            <PixelDots />
            <StepperRow label="긴 휴식 (분)" value={draft.longBreakMin} onDelta={(d) => patch({ longBreakMin: step5(draft.longBreakMin, d) })} />
            <PixelDots />
            <StepperRow label="긴 휴식 주기 (세트)" value={draft.longBreakEvery} onDelta={(d) => patch({ longBreakEvery: draft.longBreakEvery + d })} />
          </>
        )}
        <PixelButton label="적용" block onPress={() => onApply(draft)} style={styles.apply} />
      </PixelSheet>
    );
  },
);

const styles = StyleSheet.create({
  body: { padding: 20, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: MIN_TOUCH },
  rowLabel: { fontSize: 14 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepTarget: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  stepBox: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 0 },
  stepText: { fontSize: 16 },
  valueField: {
    minWidth: 48,
    minHeight: 36,
    borderBottomWidth: 2,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  value: { fontSize: 14, textAlign: 'center' },
  apply: { marginTop: 10 },
});
