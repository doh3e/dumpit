import { BottomSheetModal, BottomSheetScrollView, BottomSheetTextInput, type BottomSheetScrollViewMethods } from '@gorhom/bottom-sheet';
import { useQueryClient } from '@tanstack/react-query';
import { forwardRef, useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type NativeMethods } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetFocus } from '../../a11y/useSheetFocus';
import { useSheetHandle } from '../../hooks/useSheetHandle';
import { useContentFrame } from '../../layout/useContentFrame';
import { useSheetKeyboardOverlap } from '../../layout/useSheetKeyboardOverlap';
import { getApiErrorMessage } from '../../api/client';
import { createTask } from '../../api/tasks';
import { invalidateAfterAi, useAiUsage } from '../../query/hooks';
import { keys } from '../../query/keys';
import { AI_COSTS, TASK_CATEGORIES } from '../../tasks/constants';
import { parseDate, toLocalDateTimeString } from '../../tasks/dates';
import { buildDeadlinePayload, type DeadlineMode } from '../../tasks/deadlineMode';
import type { Category } from '../../api/types';
import { useTheme } from '../../theme/useTheme';
import { PixelIcon, type PixelIconName } from '../common/PixelIcon';
import { Chip } from '../retro/Chip';
import { RetroButton } from '../retro/RetroButton';
import { useToast } from '../retro/ToastProvider';
import { DateTimeField } from './DateTimeField';

const DEADLINE_MODES: { id: DeadlineMode; label: string; icon?: PixelIconName }[] = [
  { id: 'AI', label: 'AI가 알아서', icon: 'sparkle' },
  { id: 'TODAY', label: '오늘까지' },
  { id: 'NONE', label: '언젠가', icon: 'moon' },
  { id: 'CUSTOM', label: '직접', icon: 'calendar' },
];

function next30(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil((d.getMinutes() + 1) / 30) * 30);
  return toLocalDateTimeString(d);
}

/** ＋ → 태스크 추가 바텀시트 (웹 AddTaskModal 패리티). ref.present()로 연다 */
export const AddTaskSheet = forwardRef<BottomSheetModal>(function AddTaskSheet(_props, ref) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const { height: windowHeight } = useWindowDimensions();
  const topInset = insets.top + 12;
  const maxContentHeight = Math.max(0, windowHeight - topInset - insets.bottom - 12);
  const toast = useToast();
  const qc = useQueryClient();
  const aiUsage = useAiUsage();
  const sheetRef = useSheetHandle(ref);
  const { headingRef, onChange } = useSheetFocus(() => sheetRef.current?.dismiss());
  const scrollRef = useRef<(BottomSheetScrollViewMethods & NativeMethods) | null>(null);
  const { keyboardOverlap, onViewportLayout, resetKeyboardOverlap } = useSheetKeyboardOverlap(scrollRef);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deadlineMode, setDeadlineMode] = useState<DeadlineMode>('AI');
  const [customDeadline, setCustomDeadline] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [useEstimate, setUseEstimate] = useState(false);
  const [estimate, setEstimate] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  // 한글 IME 조합 보호: 입력은 uncontrolled — 리셋은 key 교체로 리마운트
  const [formKey, setFormKey] = useState(0);

  const remaining = aiUsage.data?.remaining ?? Infinity;

  const { deadline, noDeadline } = useMemo(
    () => buildDeadlinePayload(deadlineMode, customDeadline),
    [deadlineMode, customDeadline],
  );

  const startAfterDeadline = useMemo(() => {
    const s = parseDate(startTime);
    const d = parseDate(deadline);
    return !!(s && d && s > d);
  }, [startTime, deadline]);

  const blocked =
    !title.trim() || saving || remaining < AI_COSTS.TASK_CREATE ||
    (deadlineMode === 'CUSTOM' && !customDeadline) || startAfterDeadline;

  const reset = useCallback(() => {
    setTitle(''); setDescription(''); setDeadlineMode('AI'); setCustomDeadline(null);
    setMoreOpen(false); setStartTime(null); setUseEstimate(false); setEstimate(''); setCategory(null);
    setFormKey((k) => k + 1);   // uncontrolled 입력 리마운트
  }, []);
  const handleDismiss = useCallback(() => {
    resetKeyboardOverlap();
    reset();
  }, [reset, resetKeyboardOverlap]);
  const dismiss = useCallback(() => {
    sheetRef.current?.dismiss();
  }, [sheetRef]);

  const submit = useCallback(async () => {
    setSaving(true);
    try {
      await createTask({
        title: title.trim(),
        description: description.trim() || null,
        deadline, noDeadline,
        startTime: startTime ?? null,
        estimatedMinutes: useEstimate && estimate ? parseInt(estimate, 10) : null,
        category: category ?? null,   // null = 서버 AI 자동 분류
      });
      qc.invalidateQueries({ queryKey: keys.planning });
      invalidateAfterAi(qc);
      toast.show('덤프 완료! 할 일에 추가했어요.');
      reset();
      sheetRef.current?.dismiss();
    } catch (e) {
      toast.error(getApiErrorMessage(e, '추가에 실패했어요.'));
    } finally {
      setSaving(false);
    }
  }, [title, description, deadline, noDeadline, startTime, useEstimate, estimate, category, qc, toast, reset, sheetRef]);

  return (
    <BottomSheetModal
      ref={sheetRef}
      enableDynamicSizing
      topInset={topInset}
      maxDynamicContentSize={maxContentHeight}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      onDismiss={handleDismiss}
      onChange={onChange}
      backgroundStyle={{ backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line }}
      handleIndicatorStyle={{ backgroundColor: colors.line, width: 44 }}
    >
      {/* 하단 인셋 — 고정 paddingBottom만 두면 edge-to-edge에서 마감·시작시간 필드를 펼쳤을 때
          시트가 길어지며 추가 버튼이 OS 내비 바에 가려진다 */}
      <BottomSheetScrollView
        ref={scrollRef}
        onLayout={onViewportLayout}
        accessibilityViewIsModal
        contentContainerStyle={StyleSheet.flatten([styles.body, frame, { paddingBottom: insets.bottom + 24 + keyboardOverlap }])}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headingRow}>
          <Text ref={headingRef} accessibilityRole="header" style={[styles.heading, { color: colors.fg, fontFamily: fonts.displayBold }]}>태스크 추가</Text>
          <Pressable onPress={dismiss} accessibilityRole="button" accessibilityLabel="태스크 추가 닫기" style={({ pressed }) => [styles.close, { backgroundColor: pressed ? colors.chip : 'transparent' }]}>
            <Text style={{ color: colors.fg, fontFamily: fonts.chrome }}>✕</Text>
          </Pressable>
        </View>

        <BottomSheetTextInput
          key={`title-${formKey}`}
          defaultValue=""
          onChangeText={setTitle}
          maxLength={200}
          autoFocus
          placeholder="할 일을 입력하세요"
          placeholderTextColor={colors.sub}
          style={[styles.input, { borderColor: colors.line, color: colors.fg, fontFamily: fonts.body, backgroundColor: colors.bg }]}
          accessibilityLabel="할 일 제목"
        />
        <BottomSheetTextInput
          key={`memo-${formKey}`}
          defaultValue=""
          onChangeText={setDescription}
          maxLength={1000}
          multiline
          numberOfLines={2}
          placeholder="메모 (선택)"
          placeholderTextColor={colors.sub}
          style={[styles.input, styles.memo, { borderColor: colors.line, color: colors.fg, fontFamily: fonts.body, backgroundColor: colors.bg }]}
          accessibilityLabel="메모"
        />

        <View style={styles.deadlineGrid}>
          {DEADLINE_MODES.map((m) => (
            <Chip
              key={m.id}
              label={m.label}
              icon={m.icon ? <PixelIcon name={m.icon} size={12} /> : undefined}
              selected={deadlineMode === m.id}
              appearance="refined" insetTarget targetStyle={styles.deadlineTarget} surfaceStyle={styles.deadlineSurface} onPress={() => setDeadlineMode(m.id)}
            />
          ))}
        </View>
        {deadlineMode === 'CUSTOM' && (
          <DateTimeField value={customDeadline} onChange={setCustomDeadline} minimumDate={new Date()} placeholder="마감 일시 선택" />
        )}

        <Pressable
          onPress={() => setMoreOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={moreOpen ? '옵션 접기 ▲' : '옵션 더보기 ▼'}
          accessibilityState={{ expanded: moreOpen }}
          style={({ pressed }) => [styles.moreToggle, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
        >
          <Text style={[styles.moreToggleText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>{moreOpen ? '옵션 접기' : '옵션 더보기'}</Text>
          <Text style={[styles.moreToggleArrow, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>{moreOpen ? '▲' : '▼'}</Text>
        </Pressable>
        {moreOpen && (
          <View style={styles.more}>
            <View style={styles.optionRow}>
              <Chip
                label="시작 시간"
                selected={startTime != null}
                appearance="refined" insetTarget onPress={() => setStartTime(startTime == null ? next30() : null)}
              />
              {startTime != null && (
                <View style={styles.optionField}>
                  <DateTimeField value={startTime} onChange={setStartTime} />
                </View>
              )}
            </View>
            <View style={styles.optionRow}>
              <Chip
                label="예상 시간(분)"
                selected={useEstimate}
                appearance="refined" insetTarget onPress={() => {
                  const next = !useEstimate;
                  setUseEstimate(next);
                  if (next && !estimate) setEstimate('30');
                  if (!next) setEstimate('');
                }}
              />
              {useEstimate && (
                <BottomSheetTextInput
                  value={estimate}
                  onChangeText={(v) => setEstimate(v.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  maxLength={4}
                  style={[styles.input, styles.estimate, { borderColor: colors.line, color: colors.fg, fontFamily: fonts.chrome, backgroundColor: colors.bg }]}
                  accessibilityLabel="예상 시간(분)"
                />
              )}
            </View>
            {/* 시트 안 가로 ScrollView는 팬 제스처에 먹혀 스와이프 불가 — 칩 행은 wrap으로 */}
            <View style={styles.chipRow}>
              <Chip appearance="refined" insetTarget label="AI 자동" icon={<PixelIcon name="sparkle" size={12} />} selected={category === null} onPress={() => setCategory(null)} />
              {TASK_CATEGORIES.map((c) => (
                <Chip
                  key={c.value}
                  label={c.label}
                  icon={<PixelIcon name={c.icon} size={12} />}
                  appearance="refined" insetTarget selected={category === c.value}
                  onPress={() => setCategory(c.value)}
                />
              ))}
            </View>
          </View>
        )}

        {startAfterDeadline && (
          <Text style={[styles.warnText, { color: colors.warnText, fontFamily: fonts.body }]}>
            시작 시간이 마감보다 늦어요.
          </Text>
        )}

        <View style={styles.footer}>
          <Text style={[styles.cost, { color: remaining < AI_COSTS.TASK_CREATE ? colors.accentText : colors.sub, fontFamily: fonts.chrome }]}>
            {remaining < AI_COSTS.TASK_CREATE ? (
              '오늘 AI를 다 썼어요'
            ) : (
              <>
                {/* AI 포인트 화폐 기호 — 웹 token 도트와 통일 (Text 내 인라인 이미지) */}
                <PixelIcon name="token" size={11} /> {AI_COSTS.TASK_CREATE}점 사용
              </>
            )}
          </Text>
          <View style={styles.actions}>
            <RetroButton appearance="refined" label="취소" variant="ghost" onPress={dismiss} />
            <RetroButton appearance="refined" label="추가" onPress={submit} busy={saving} disabled={blocked} />
          </View>
        </View>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
});

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 28, gap: 10 },
  heading: { fontSize: 16, marginBottom: 2 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  input: { borderWidth: 1.5, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  memo: { minHeight: 56, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  deadlineGrid: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  deadlineTarget: { flexBasis: '48%', flexGrow: 1, minWidth: 0 },
  deadlineSurface: { alignSelf: 'stretch', width: '100%' },
  moreToggle: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 4 },
  moreToggleText: { fontSize: 12 },
  moreToggleArrow: { fontSize: 10 },
  more: { gap: 10 },
  optionRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  optionField: { flex: 1 },
  estimate: { width: 90, textAlign: 'center' },
  warnText: { fontSize: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  actions: { flexDirection: 'row', gap: 8 },
  cost: { fontSize: 11 },
});
