import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetFocus } from '../../a11y/useSheetFocus';
import { useSheetHandle } from '../../hooks/useSheetHandle';
import { useContentFrame } from '../../layout/useContentFrame';
import { clampSettings, type PomodoroSettings } from '../../pomodoro/engine';
import { useTheme } from '../../theme/useTheme';
import { RetroButton } from '../retro/RetroButton';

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
        <Pressable onPress={() => onDelta(-1)} accessibilityRole="button" accessibilityLabel={`${label} 줄이기`}
          style={({ pressed }) => [styles.stepBtn, { borderColor: pressed ? colors.fg : colors.line, backgroundColor: pressed ? colors.chip : colors.card }]}>
          <Text style={[styles.stepText, { color: colors.fg, fontFamily: fonts.chrome }]}>−</Text>
        </Pressable>
        <Text style={[styles.value, { color: colors.fg, fontFamily: fonts.chrome }]}>{display ?? value}</Text>
        <Pressable onPress={() => onDelta(1)} accessibilityRole="button" accessibilityLabel={`${label} 늘리기`}
          style={({ pressed }) => [styles.stepBtn, { borderColor: pressed ? colors.fg : colors.line, backgroundColor: pressed ? colors.chip : colors.card }]}>
          <Text style={[styles.stepText, { color: colors.fg, fontFamily: fonts.chrome }]}>＋</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** 뽀모도로 설정 시트 — 실행 중에는 열지 않는다(설정 변경 = 리셋 후 재시작 정책) */
export const PomodoroSettingsSheet = forwardRef<BottomSheetModal, Props>(
  function PomodoroSettingsSheet({ initial, onApply }, ref) {
    const { colors, fonts } = useTheme();
    const insets = useSafeAreaInsets();
    const frame = useContentFrame(20);
    const { height: windowHeight } = useWindowDimensions();
    const topInset = insets.top + 12;
    const maxContentHeight = Math.max(0, windowHeight - topInset - insets.bottom - 12);
    const sheetRef = useSheetHandle(ref);
    const { headingRef, onChange } = useSheetFocus(() => sheetRef.current?.dismiss());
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
      <BottomSheetModal
        ref={sheetRef}
        enableDynamicSizing
        topInset={topInset}
        maxDynamicContentSize={maxContentHeight}
        onDismiss={() => setDraftState({ initial, draft: initial })}
        onChange={onChange}
        backgroundStyle={{ backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line }}
        handleIndicatorStyle={{ backgroundColor: colors.line }}
      >
        {/* 하단 인셋 — 고정 paddingBottom만 두면 edge-to-edge에서 적용 버튼이 OS 내비 바에 가려진다 */}
        <BottomSheetScrollView
          accessibilityViewIsModal
          contentContainerStyle={StyleSheet.flatten([styles.body, frame, { paddingBottom: insets.bottom + 24 }])}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.headingRow}>
            <Text ref={headingRef} accessibilityRole="header" style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>타이머 설정</Text>
            <Pressable onPress={() => sheetRef.current?.dismiss()} accessibilityRole="button" accessibilityLabel="타이머 설정 취소" style={({ pressed }) => [styles.close, { backgroundColor: pressed ? colors.chip : 'transparent' }]}>
              <Text style={{ color: colors.fg, fontFamily: fonts.chrome }}>취소</Text>
            </Pressable>
          </View>
          <StepperRow label="집중 (분)" value={draft.focusMin} onDelta={(d) => patch({ focusMin: step5(draft.focusMin, d) })} />
          <StepperRow label="휴식 (분)" value={draft.breakMin} onDelta={(d) => patch({ breakMin: draft.breakMin + d })} />
          <StepperRow label="세트 수" value={draft.setsTarget} display={draft.setsTarget === 0 ? '∞' : String(draft.setsTarget)}
            onDelta={(d) => patch({ setsTarget: draft.setsTarget + d })} />
          {draft.setsTarget !== 1 && (
            <>
              <StepperRow label="긴 휴식 (분)" value={draft.longBreakMin} onDelta={(d) => patch({ longBreakMin: step5(draft.longBreakMin, d) })} />
              <StepperRow label="긴 휴식 주기 (세트)" value={draft.longBreakEvery} onDelta={(d) => patch({ longBreakEvery: draft.longBreakEvery + d })} />
            </>
          )}
          <RetroButton appearance="refined" label="적용" onPress={() => onApply(draft)} style={styles.apply} />
        </BottomSheetScrollView>
      </BottomSheetModal>
    );
  },
);

const styles = StyleSheet.create({
  body: { padding: 20, paddingBottom: 32, gap: 12 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 16, marginBottom: 4 },
  close: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLabel: { fontSize: 14 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 48, height: 48, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 16 },
  value: { fontSize: 14, minWidth: 32, textAlign: 'center' },
  apply: { marginTop: 8 },
});
