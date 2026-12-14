import { type BottomSheetModal } from '@gorhom/bottom-sheet';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getApiErrorMessage } from '../../api/client';
import { useSaveSettings, useUserSettings } from '../../query/routineHooks';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import PixelFrame from '../common/PixelFrame';
import { PixelSheet } from '../common/PixelSheet';
import { useToast } from '../common/ToastProvider';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** 활동 시간 한 줄(E1, routine_v2) + 도트 바텀시트 편집기 — 서버 /me/settings 소비 */
export function ActiveHoursCard() {
  const { colors, fonts } = useTheme();
  const toast = useToast();
  const settings = useUserSettings();
  const save = useSaveSettings();
  const sheet = useRef<BottomSheetModal>(null);

  const serverBaseline = settings.data
    ? { start: settings.data.routineStartHour, end: settings.data.routineEndHour }
    : null;
  const serverVersion = serverBaseline ? `${serverBaseline.start}:${serverBaseline.end}` : null;
  const [editor, setEditor] = useState(() => ({
    baseline: serverBaseline,
    draft: serverBaseline ?? { start: 9, end: 22 },
    observedServerVersion: serverVersion,
  }));
  const [saveError, setSaveError] = useState<string | null>(null);
  const savingRef = useRef(false);
  if (serverBaseline && editor.observedServerVersion !== serverVersion) {
    const wasDirty = editor.baseline !== null && (
      editor.draft.start !== editor.baseline.start || editor.draft.end !== editor.baseline.end
    );
    setEditor({
      baseline: serverBaseline,
      draft: wasDirty ? editor.draft : serverBaseline,
      observedServerVersion: serverVersion,
    });
  }
  const { baseline, draft } = editor;
  const draftStart = draft.start;
  const draftEnd = draft.end;
  const start = baseline?.start ?? 9;
  const end = baseline?.end ?? 22;
  const dirty = baseline !== null && (draftStart !== baseline.start || draftEnd !== baseline.end);
  const wraps = draftStart > draftEnd;

  const resetDraft = () => {
    if (!editor.baseline) return;
    setEditor((current) => ({ ...current, draft: current.baseline ?? current.draft }));
    setSaveError(null);
  };

  const openEditor = () => {
    if (!editor.baseline) return;
    resetDraft();
    sheet.current?.present();
  };

  const onSave = () => {
    if (savingRef.current || !editor.baseline || !dirty || draftStart === draftEnd) return;
    savingRef.current = true;
    setSaveError(null);
    save.mutate(
      { routineStartHour: draftStart, routineEndHour: draftEnd },
      {
        onSuccess: (saved) => {
          const next = { start: saved.routineStartHour, end: saved.routineEndHour };
          setEditor({
            baseline: next,
            draft: next,
            observedServerVersion: `${next.start}:${next.end}`,
          });
          toast.show('활동 시간을 저장했어요.');
        },
        onError: (e) => {
          const message = getApiErrorMessage(e, '저장하지 못했어요.');
          setSaveError(message);
          toast.error(message);
        },
        onSettled: () => { savingRef.current = false; },
      },
    );
  };

  const handleCloseRequest = () => {
    if (savingRef.current || save.isPending) return;
    resetDraft();
    sheet.current?.dismiss();
  };

  const rangeText = baseline
    ? `${hh(start)} ~ ${start > end ? `다음날 ${hh(end)}` : hh(end)}`
    : settings.isError
      ? '불러오지 못했어요'
      : '불러오는 중…';

  return (
    <View style={styles.wrap}>
      <View style={styles.barRow}>
        <Text
          numberOfLines={1}
          style={[styles.lineText, { color: colors.fg, fontFamily: fonts.display }]}
        >
          활동 시간{' '}
          <Text style={[styles.rangeText, { color: baseline ? colors.fg : colors.sub, fontFamily: fonts.chrome }]}>
            {rangeText}
          </Text>
        </Text>
        <Pressable
          onPress={baseline ? openEditor : undefined}
          disabled={!baseline}
          accessibilityRole="button"
          accessibilityLabel="변경"
          accessibilityState={{ disabled: !baseline }}
          style={({ pressed }) => [
            styles.changeBtn,
            {
              backgroundColor: pressed && baseline ? colors.chip : 'transparent',
              opacity: baseline ? 1 : 0.45,
            },
          ]}
        >
          <Text style={[styles.changeLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            변경
          </Text>
        </Pressable>
      </View>
      <PixelDots />

      <PixelSheet
        ref={sheet}
        title="활동 시간"
        closeLabel="활동 시간 닫기"
        closeDisabled={save.isPending}
        onRequestDismiss={handleCloseRequest}
        onDismiss={resetDraft}
        enablePanDownToClose={!save.isPending}
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
        contentPad={20}
        contentStyle={styles.sheetBody}
      >
        <Text accessibilityRole="header" style={[styles.sheetTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
          하루 시작 시각
        </Text>
        <View style={styles.grid}>
          {/* 24칸 격자가 둘이라 "09:00"만으로는 시작·끝을 가릴 수 없다 */}
          {HOURS.map((h) => {
            const selected = h === draftStart;
            return (
              <Pressable
                key={`s${h}`}
                disabled={save.isPending}
                onPress={() => {
                  setEditor((current) => ({ ...current, draft: { ...current.draft, start: h } }));
                }}
                accessibilityRole="button"
                accessibilityLabel={`시작 ${h}시`}
                accessibilityState={{ selected, disabled: save.isPending }}
                style={styles.hourTarget}
              >
                {selected ? (
                  <PixelFrame color={colors.pxLine} style={[styles.hourCell, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.hourText, { color: colors.onAccentSoft, fontFamily: fonts.chrome }]}>
                      {hh(h)}
                    </Text>
                  </PixelFrame>
                ) : (
                  <View style={[styles.hourCell, styles.hourIdle, { backgroundColor: colors.bg, borderBottomColor: colors.sub }]}>
                    <Text style={[styles.hourText, { color: colors.fg, fontFamily: fonts.chrome }]}>
                      {hh(h)}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        <Text accessibilityRole="header" style={[styles.sheetTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
          하루 끝 시각
        </Text>
        <View style={styles.grid}>
          {HOURS.map((h) => {
            const selected = h === draftEnd;
            return (
              <Pressable
                key={`e${h}`}
                disabled={save.isPending}
                onPress={() => {
                  setEditor((current) => ({ ...current, draft: { ...current.draft, end: h } }));
                }}
                accessibilityRole="button"
                accessibilityLabel={`끝 ${h}시`}
                accessibilityState={{ selected, disabled: save.isPending }}
                style={styles.hourTarget}
              >
                {selected ? (
                  <PixelFrame color={colors.pxLine} style={[styles.hourCell, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.hourText, { color: colors.onAccentSoft, fontFamily: fonts.chrome }]}>
                      {hh(h)}
                    </Text>
                  </PixelFrame>
                ) : (
                  <View style={[styles.hourCell, styles.hourIdle, { backgroundColor: colors.bg, borderBottomColor: colors.sub }]}>
                    <Text style={[styles.hourText, { color: colors.fg, fontFamily: fonts.chrome }]}>
                      {hh(h)}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {wraps && (
          <Text style={[styles.wrapNote, { color: colors.warnText, fontFamily: fonts.body }]}>
            자정을 넘겨 다음날 새벽 {hh(draftEnd)}까지 이어지는 야행성 일과예요.
          </Text>
        )}
        {draftStart === draftEnd && (
          <Text accessibilityRole="alert" style={[styles.wrapNote, { color: colors.warnText, fontFamily: fonts.body }]}>
            시작과 끝이 같을 수는 없어요.
          </Text>
        )}
        {saveError && (
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[styles.error, { color: colors.dangerText, fontFamily: fonts.body }]}>
            {saveError}
          </Text>
        )}
        <PixelButton
          label="활동 시간 저장"
          block
          onPress={onSave}
          busy={save.isPending}
          disabled={!dirty || draftStart === draftEnd}
          style={styles.saveBtn}
        />
      </PixelSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: MIN_TOUCH,
  },
  lineText: { fontSize: 14, lineHeight: 20, flex: 1, flexShrink: 1 },
  rangeText: { fontSize: 13, lineHeight: 20 },
  changeBtn: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  changeLabel: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  sheetBody: { padding: 20, gap: 10 },
  sheetTitle: { fontSize: 14, marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  hourTarget: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  hourCell: {
    minWidth: 56,
    minHeight: 34,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  hourIdle: { borderBottomWidth: 2 },
  hourText: { fontSize: 12 },
  wrapNote: { fontSize: 12, lineHeight: 18 },
  error: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  saveBtn: { marginTop: 8 },
});
