import { type BottomSheetModal, type BottomSheetScrollViewMethods } from '@gorhom/bottom-sheet';
import { useQueryClient } from '@tanstack/react-query';
import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type NativeMethods } from 'react-native';
import { getApiErrorMessage } from '../../api/client';
import { createTask } from '../../api/tasks';
import type { Category } from '../../api/types';
import { useDraftGuard } from '../../draft/useDraftGuard';
import { useSheetKeyboardOverlap } from '../../layout/useSheetKeyboardOverlap';
import { invalidateAfterAi, useAiUsage } from '../../query/hooks';
import { keys } from '../../query/keys';
import { AI_COSTS, TASK_CATEGORIES, getCategory } from '../../tasks/constants';
import { parseDate, toLocalDateTimeString } from '../../tasks/dates';
import { buildDeadlinePayload, type DeadlineMode } from '../../tasks/deadlineMode';
import { useTheme } from '../../theme/useTheme';
import { DraftRestoredStrip } from '../common/DraftRestoredStrip';
import { MIN_TOUCH } from '../common/hit';
import PixelButton from '../common/PixelButton';
import { PixelCheckbox } from '../common/PixelCheckbox';
import PixelDots from '../common/PixelDots';
import { PixelField } from '../common/PixelField';
import PixelFrame from '../common/PixelFrame';
import PixelGlyph from '../common/PixelGlyph';
import { PixelIcon } from '../common/PixelIcon';
import { PixelSheet } from '../common/PixelSheet';
import TabStrip from '../common/TabStrip';
import { useToast } from '../common/ToastProvider';
import { DateTimeField } from './DateTimeField';

const DEADLINE_TABS: readonly { id: DeadlineMode; label: string }[] = [
  { id: 'AI', label: 'AI가 알아서' },
  { id: 'TODAY', label: '오늘까지' },
  { id: 'NONE', label: '언젠가' },
  { id: 'CUSTOM', label: '직접' },
];

type AddTaskDraft = {
  title: string;
  description: string;
  deadlineMode: DeadlineMode;
  customDeadline: string | null;
  moreOpen: boolean;
  startTime: string | null;
  useEstimate: boolean;
  estimate: string;
  category: Category | null;
};

function next30(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil((d.getMinutes() + 1) / 30) * 30);
  return toLocalDateTimeString(d);
}

/** ＋ → 태스크 추가 도트 바텀시트 (웹 AddTaskModal 패리티). ref.present()로 연다 */
export const AddTaskSheet = forwardRef<BottomSheetModal>(function AddTaskSheet(_props, ref) {
  const { colors, fonts } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const aiUsage = useAiUsage();
  const sheetRef = useRef<BottomSheetModal>(null);
  const scrollRef = useRef<(BottomSheetScrollViewMethods & NativeMethods) | null>(null);
  const { keyboardOverlap, onViewportLayout, resetKeyboardOverlap } = useSheetKeyboardOverlap(scrollRef);

  const [isOpen, setIsOpen] = useState(false);
  const [minDate, setMinDate] = useState<Date>(() => new Date());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [initialTitle, setInitialTitle] = useState('');
  const [initialDescription, setInitialDescription] = useState('');
  const [deadlineMode, setDeadlineMode] = useState<DeadlineMode>('AI');
  const [customDeadline, setCustomDeadline] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [useEstimate, setUseEstimate] = useState(false);
  const [estimate, setEstimate] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  // 한글 IME 조합 보호: 입력은 uncontrolled — 리셋·복원만 key 교체로 리마운트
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

  const draftSnapshot = useMemo<AddTaskDraft>(() => ({
    title,
    description,
    deadlineMode,
    customDeadline,
    moreOpen,
    startTime,
    useEstimate,
    estimate,
    category,
  }), [title, description, deadlineMode, customDeadline, moreOpen, startTime, useEstimate, estimate, category]);

  // 새 창은 글 칸(제목·메모)에 내용이 있을 때만 닫기 경고(§9.1)
  const isDirty = title.trim().length > 0 || description.trim().length > 0;

  const { restored, loadDraft, clearDraft, requestClose } = useDraftGuard<AddTaskDraft>({
    formKey: 'task:new',
    enabled: isOpen,
    isDirty,
    snapshot: draftSnapshot,
  });

  const resetLocalFields = useCallback(() => {
    setTitle('');
    setDescription('');
    setInitialTitle('');
    setInitialDescription('');
    setDeadlineMode('AI');
    setCustomDeadline(null);
    setMoreOpen(false);
    setStartTime(null);
    setUseEstimate(false);
    setEstimate('');
    setCategory(null);
    setFormKey((k) => k + 1);
  }, []);

  const applyDraft = useCallback((saved: AddTaskDraft) => {
    setTitle(saved.title);
    setDescription(saved.description);
    setInitialTitle(saved.title);
    setInitialDescription(saved.description);
    setDeadlineMode(saved.deadlineMode);
    setCustomDeadline(saved.customDeadline);
    setMoreOpen(saved.moreOpen);
    setStartTime(saved.startTime);
    setUseEstimate(saved.useEstimate);
    setEstimate(saved.estimate);
    setCategory(saved.category);
    setFormKey((k) => k + 1);
  }, []);

  useImperativeHandle(ref, (): BottomSheetModal => ({
    present: (...args) => {
      setMinDate(new Date());
      const saved = loadDraft('task:new');
      if (saved) applyDraft(saved);
      else resetLocalFields();
      setIsOpen(true);
      sheetRef.current?.present(...args);
    },
    dismiss: (...args) => sheetRef.current?.dismiss(...args),
    snapToIndex: (...args) => sheetRef.current?.snapToIndex(...args),
    snapToPosition: (...args) => sheetRef.current?.snapToPosition(...args),
    expand: (...args) => sheetRef.current?.expand(...args),
    collapse: (...args) => sheetRef.current?.collapse(...args),
    close: (...args) => sheetRef.current?.close(...args),
    forceClose: (...args) => sheetRef.current?.forceClose(...args),
  }), [applyDraft, loadDraft, resetLocalFields]);

  const handleDismiss = useCallback(() => {
    setIsOpen(false);
    resetKeyboardOverlap();
    resetLocalFields();
  }, [resetKeyboardOverlap, resetLocalFields]);

  const handleRequestDismiss = useCallback(() => {
    void requestClose(() => sheetRef.current?.dismiss());
  }, [requestClose]);

  const handleClearRestored = useCallback(() => {
    clearDraft('task:new');
    resetLocalFields();
  }, [clearDraft, resetLocalFields]);

  const blocked =
    !title.trim() || saving || remaining < AI_COSTS.TASK_CREATE ||
    (deadlineMode === 'CUSTOM' && !customDeadline) || startAfterDeadline;

  const submit = useCallback(async () => {
    setSaving(true);
    try {
      await createTask({
        title: title.trim(),
        description: description.trim() || null,
        deadline,
        noDeadline,
        startTime: startTime ?? null,
        estimatedMinutes: useEstimate && estimate ? parseInt(estimate, 10) : null,
        category: category ?? null,
      });
      qc.invalidateQueries({ queryKey: keys.planning });
      invalidateAfterAi(qc);
      clearDraft('task:new');
      setIsOpen(false);
      toast.show('할 일에 추가했어요');
      resetLocalFields();
      sheetRef.current?.dismiss();
    } catch (e) {
      toast.error(getApiErrorMessage(e, '추가에 실패했어요.'));
    } finally {
      setSaving(false);
    }
  }, [title, description, deadline, noDeadline, startTime, useEstimate, estimate, category, qc, clearDraft, toast, resetLocalFields]);

  const selectedCategoryLabel = category ? getCategory(category).label : 'AI 자동';

  return (
    <PixelSheet
      ref={sheetRef}
      title="태스크 추가"
      closeLabel="태스크 추가 닫기"
      onRequestDismiss={handleRequestDismiss}
      onDismiss={handleDismiss}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      extraBottomPadding={keyboardOverlap}
      scrollRef={scrollRef}
      onScrollViewportLayout={onViewportLayout}
    >
      {restored ? <DraftRestoredStrip onClear={handleClearRestored} /> : null}

      <PixelField
        key={`title-${formKey}`}
        inSheet
        defaultValue={initialTitle}
        onChangeText={setTitle}
        maxLength={200}
        autoFocus
        placeholder="할 일을 입력하세요"
        accessibilityLabel="할 일 제목"
      />
      <PixelField
        key={`memo-${formKey}`}
        inSheet
        defaultValue={initialDescription}
        onChangeText={setDescription}
        maxLength={1000}
        multiline
        numberOfLines={2}
        placeholder="메모 (선택)"
        accessibilityLabel="메모"
      />

      <View style={styles.section}>
        <Text style={[styles.label, { color: colors.sub, fontFamily: fonts.chrome }]}>마감</Text>
        <TabStrip
          tabs={DEADLINE_TABS}
          value={deadlineMode}
          onChange={setDeadlineMode}
          label="마감"
        />
        {deadlineMode === 'CUSTOM' && (
          <DateTimeField
            dateLabel="마감 날짜"
            timeLabel="마감 시각"
            value={customDeadline}
            onChange={setCustomDeadline}
            minimumDate={minDate}
            placeholder="선택 안 함"
            error={startAfterDeadline}
          />
        )}
      </View>

      <Pressable
        onPress={() => setMoreOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={moreOpen ? '옵션 접기 ▲' : '옵션 더보기 ▼'}
        accessibilityState={{ expanded: moreOpen }}
        style={({ pressed }) => [
          styles.moreToggle,
          { backgroundColor: pressed ? colors.chip : 'transparent' },
        ]}
      >
        <Text style={[styles.moreToggleText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
          {moreOpen ? '옵션 접기' : '옵션 더보기'}
        </Text>
        <Text style={[styles.moreToggleArrow, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
          {moreOpen ? '▲' : '▼'}
        </Text>
      </Pressable>

      {moreOpen && (
        <View style={styles.more}>
          <View style={styles.checkBlock}>
            <View style={styles.checkRow}>
              <PixelCheckbox
                checked={startTime != null}
                onChange={(next) => setStartTime(next ? next30() : null)}
                label="시작 시간"
              />
              <Text style={[styles.checkLabel, { color: colors.fg, fontFamily: fonts.body }]}>시작 시간</Text>
            </View>
            {startTime != null && (
              <DateTimeField
                dateLabel="시작 날짜"
                timeLabel="시작 시각"
                value={startTime}
                onChange={setStartTime}
                error={startAfterDeadline}
              />
            )}
          </View>

          <View style={styles.checkRow}>
            <PixelCheckbox
              checked={useEstimate}
              onChange={(next) => {
                setUseEstimate(next);
                if (next && !estimate) setEstimate('30');
                if (!next) setEstimate('');
              }}
              label="예상 시간(분)"
            />
            <Text style={[styles.checkLabel, { color: colors.fg, fontFamily: fonts.body }]}>예상 시간</Text>
            {useEstimate && (
              <View style={styles.estimateRow}>
                <PixelField
                  inSheet
                  value={estimate}
                  onChangeText={(v) => setEstimate(v.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  maxLength={4}
                  accessibilityLabel="예상 시간(분)"
                  style={styles.estimateWrap}
                  inputStyle={styles.estimateInput}
                />
                <Text style={[styles.unit, { color: colors.sub, fontFamily: fonts.body }]}>분</Text>
              </View>
            )}
          </View>

          <PixelDots />

          <View style={styles.section}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.sub, fontFamily: fonts.chrome }]}>카테고리</Text>
              <Text style={[styles.labelValue, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                {selectedCategoryLabel}
              </Text>
            </View>
            <View style={styles.catRow}>
              <Pressable
                onPress={() => setCategory(null)}
                accessibilityRole="button"
                accessibilityLabel="AI 자동"
                accessibilityState={{ selected: category === null }}
                style={styles.catTarget}
              >
                {category === null ? (
                  <PixelFrame color={colors.pxLine} style={[styles.catBox, { backgroundColor: colors.card }]}>
                    <PixelGlyph name="sparkle" size={24} color={colors.fg} />
                  </PixelFrame>
                ) : (
                  <View style={styles.catBox}>
                    <PixelGlyph name="sparkle" size={24} color={colors.sub} />
                  </View>
                )}
              </Pressable>
              {TASK_CATEGORIES.map((c) => {
                const selected = category === c.value;
                return (
                  <Pressable
                    key={c.value}
                    onPress={() => setCategory(c.value)}
                    accessibilityRole="button"
                    accessibilityLabel={c.label}
                    accessibilityState={{ selected }}
                    style={styles.catTarget}
                  >
                    {selected ? (
                      <PixelFrame color={colors.pxLine} style={[styles.catBox, { backgroundColor: colors.card }]}>
                        <PixelGlyph name={c.catKey} cat={c.catKey} size={24} />
                      </PixelFrame>
                    ) : (
                      <View style={styles.catBox}>
                        <PixelGlyph name={c.catKey} cat={c.catKey} size={24} />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      )}

      {startAfterDeadline && (
        <Text accessibilityRole="alert" style={[styles.warnText, { color: colors.warnText, fontFamily: fonts.body }]}>
          시작 시간이 마감보다 늦어요.
        </Text>
      )}

      <View style={styles.footer}>
        <Text
          style={[
            styles.cost,
            { color: remaining < AI_COSTS.TASK_CREATE ? colors.accentText : colors.sub, fontFamily: fonts.chrome },
          ]}
        >
          {remaining < AI_COSTS.TASK_CREATE ? (
            '오늘 AI를 다 썼어요'
          ) : (
            <>
              <PixelIcon name="token" size={11} /> {AI_COSTS.TASK_CREATE}점 사용
            </>
          )}
        </Text>
        <PixelButton label="추가" onPress={submit} busy={saving} disabled={blocked} />
      </View>
    </PixelSheet>
  );
});

const styles = StyleSheet.create({
  section: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, lineHeight: 16 },
  labelValue: { fontSize: 12, lineHeight: 16 },
  moreToggle: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderRadius: 0,
    paddingHorizontal: 4,
  },
  moreToggleText: { fontSize: 12 },
  moreToggleArrow: { fontSize: 12 },
  more: { gap: 10 },
  checkBlock: { gap: 6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  checkLabel: { fontSize: 14, lineHeight: 20, marginRight: 8 },
  estimateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  estimateWrap: { width: 84 },
  estimateInput: { textAlign: 'center' },
  unit: { fontSize: 13 },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  catTarget: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBox: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  warnText: { fontSize: 12, lineHeight: 18 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
  },
  cost: { fontSize: 12 },
});
