import { type BottomSheetModal, type BottomSheetScrollViewMethods } from '@gorhom/bottom-sheet';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type NativeMethods } from 'react-native';
import { getApiErrorMessage } from '../../api/client';
import { fetchTaskSource } from '../../api/ideas';
import { deleteTask, patchTask, reanalyzeTask, setSticker } from '../../api/tasks';
import type { Category, PlanningResponse, TaskResponse } from '../../api/types';
import { useDraftGuard } from '../../draft/useDraftGuard';
import { useSheetKeyboardOverlap } from '../../layout/useSheetKeyboardOverlap';
import { invalidateAfterAi, useAiUsage } from '../../query/hooks';
import { keys } from '../../query/keys';
import { AI_COSTS, TASK_CATEGORIES, getCategory } from '../../tasks/constants';
import { parseDate } from '../../tasks/dates';
import { buildDeadlinePayload, type DeadlineMode } from '../../tasks/deadlineMode';
import { updateTaskInPlanning } from '../../tasks/planningCache';
import { effectivePriority } from '../../tasks/priority';
import { buildPriorityPatch } from '../../tasks/priorityPatch';
import { useTheme } from '../../theme/useTheme';
import { useConfirm } from '../common/ConfirmDialogProvider';
import { DraftRestoredStrip } from '../common/DraftRestoredStrip';
import { MIN_TOUCH } from '../common/hit';
import PixelButton from '../common/PixelButton';
import { PixelCheckbox } from '../common/PixelCheckbox';
import PixelDots from '../common/PixelDots';
import { PixelField } from '../common/PixelField';
import PixelFrame from '../common/PixelFrame';
import PixelGlyph from '../common/PixelGlyph';
import { PixelIcon } from '../common/PixelIcon';
import { PixelMeter } from '../common/PixelMeter';
import { PixelSheet } from '../common/PixelSheet';
import TabStrip from '../common/TabStrip';
import TextLink, { TEXT_LINK_DISABLED_OPACITY, TEXT_LINK_PAD } from '../common/TextLink';
import { useToast } from '../common/ToastProvider';
import { DateTimeField } from './DateTimeField';
import { StickerSlot, useStickerSlotFocus } from './StickerSlot';
import { openStickerShop, StickerTray } from './StickerTray';
import { SubtaskProposalSheet, type SubtaskProposalSheetHandle } from './SubtaskProposalSheet';

export type TaskDetailSheetHandle = { present(task: TaskResponse): void };

// 웹 EditTaskModal 패리티 — 수정에서는 AI 재추론 모드 없음 (PATCH가 마감 재추론을 보장하지 않음)
const DEADLINE_TABS: readonly { id: DeadlineMode; label: string }[] = [
  { id: 'TODAY', label: '오늘까지' },
  { id: 'NONE', label: '언젠가' },
  { id: 'CUSTOM', label: '직접' },
];

type TaskEditDraft = {
  title: string;
  description: string;
  deadlineMode: DeadlineMode;
  customDeadline: string | null;
  useStart: boolean;
  startTime: string | null;
  useEstimate: boolean;
  estimate: string;
  category: Category | null;
  priorityScore: number;
  priorityDirty: boolean;
  clearOverride: boolean;
};

function buildInitialDraft(target: TaskResponse): TaskEditDraft {
  const start = target.startTime ? target.startTime.slice(0, 16) : '';
  return {
    title: target.title,
    description: target.description ?? '',
    deadlineMode: target.deadline ? 'CUSTOM' : 'NONE',
    customDeadline: target.deadline ? target.deadline.slice(0, 16) : null,
    useStart: Boolean(start),
    startTime: start || null,
    useEstimate: target.estimatedMinutes != null,
    estimate: target.estimatedMinutes != null ? String(target.estimatedMinutes) : '',
    // 레거시 ROUTINE은 선택 없음으로 두어 OTHER로 덮어쓰지 않는다
    category: target.category === 'ROUTINE' ? null : target.category,
    priorityScore: target.userPriorityScore ?? target.aiPriorityScore ?? 0.5,
    priorityDirty: false,
    clearOverride: false,
  };
}

function isSameDraft(a: TaskEditDraft, b: TaskEditDraft): boolean {
  return (
    a.title === b.title
    && a.description === b.description
    && a.deadlineMode === b.deadlineMode
    && a.customDeadline === b.customDeadline
    && a.useStart === b.useStart
    && a.startTime === b.startTime
    && a.useEstimate === b.useEstimate
    && a.estimate === b.estimate
    && a.category === b.category
    && a.priorityDirty === b.priorityDirty
    && a.clearOverride === b.clearOverride
    && (!a.priorityDirty || a.priorityScore === b.priorityScore)
  );
}

/** 태스크 상세 — 수정·중요도·스티커·AI 재분석·쪼개기·삭제 (웹 EditTaskModal 이식) */
export const TaskDetailSheet = forwardRef<TaskDetailSheetHandle>(function TaskDetailSheet(_props, ref) {
  const { colors, fonts } = useTheme();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const aiUsage = useAiUsage();
  const sheetRef = useRef<BottomSheetModal>(null);
  const splitRef = useRef<SubtaskProposalSheetHandle>(null);
  const scrollRef = useRef<(BottomSheetScrollViewMethods & NativeMethods) | null>(null);
  const { keyboardOverlap, onViewportLayout, resetKeyboardOverlap } = useSheetKeyboardOverlap(scrollRef);
  // 지금 열려 있는 태스크 id — 늦게 도착한 응답이 다른 태스크 상태를 오염시키지 않게 가드
  const presentedIdRef = useRef<string | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [minDate, setMinDate] = useState<Date>(() => new Date());
  const [task, setTask] = useState<TaskResponse | null>(null);
  const taskId = task?.taskId;
  const source = useQuery({
    queryKey: keys.taskSource(taskId),
    enabled: isOpen && !!taskId && !task?.parentTaskId && !task?.routineId,
    queryFn: () => fetchTaskSource(taskId!),
    retry: false,
    staleTime: 0,
  });
  const [baseline, setBaseline] = useState<TaskEditDraft | null>(null);
  const [inputVersion, setInputVersion] = useState(0);
  const [initialTitle, setInitialTitle] = useState('');
  const [initialDescription, setInitialDescription] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deadlineMode, setDeadlineMode] = useState<DeadlineMode>('NONE');
  const [customDeadline, setCustomDeadline] = useState<string | null>(null);
  const [useStart, setUseStart] = useState(false);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [initialStartTime, setInitialStartTime] = useState<string>('');
  const [useEstimate, setUseEstimate] = useState(false);
  const [estimate, setEstimate] = useState('');
  const [category, setCategory] = useState<Category | null>('OTHER');
  const [priorityScore, setPriorityScore] = useState(0.5);
  // 중요도는 막대를 실제로 조작했을 때만 저장 — 저장만으로 자동 조정이 꺼지지 않게(§9.1)
  const [priorityDirty, setPriorityDirty] = useState(false);
  const [clearOverride, setClearOverride] = useState(false);
  const [stickerBusy, setStickerBusy] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const { slotRef, focusSlot } = useStickerSlotFocus();
  const [reanalyzing, setReanalyzing] = useState(false);
  const [saving, setSaving] = useState(false);

  const remaining = aiUsage.data?.remaining ?? Infinity;
  const reanalyzeOff = reanalyzing || remaining < AI_COSTS.TASK_REANALYZE;

  const currentSnapshot = useMemo<TaskEditDraft>(() => ({
    title,
    description,
    deadlineMode,
    customDeadline,
    useStart,
    startTime,
    useEstimate,
    estimate,
    category,
    priorityScore,
    priorityDirty,
    clearOverride,
  }), [
    title, description, deadlineMode, customDeadline, useStart, startTime,
    useEstimate, estimate, category, priorityScore, priorityDirty, clearOverride,
  ]);

  const formKey = task ? `task:edit:${task.taskId}` : null;
  const isDirty = baseline != null && !isSameDraft(currentSnapshot, baseline);

  const { restored, loadDraft, clearDraft, requestClose } = useDraftGuard<TaskEditDraft>({
    formKey,
    enabled: isOpen && task != null,
    isDirty,
    snapshot: currentSnapshot,
  });

  const hydrate = useCallback((d: TaskEditDraft, bumpKey: boolean) => {
    setTitle(d.title);
    setDescription(d.description);
    setInitialTitle(d.title);
    setInitialDescription(d.description);
    setDeadlineMode(d.deadlineMode);
    setCustomDeadline(d.customDeadline);
    setUseStart(d.useStart);
    setStartTime(d.startTime);
    setUseEstimate(d.useEstimate);
    setEstimate(d.estimate);
    setCategory(d.category);
    setPriorityScore(d.priorityScore);
    setPriorityDirty(d.priorityDirty);
    setClearOverride(d.clearOverride);
    if (bumpKey) setInputVersion((v) => v + 1);
  }, []);

  useImperativeHandle(ref, () => ({
    present(target: TaskResponse) {
      presentedIdRef.current = target.taskId;
      setMinDate(new Date());
      setStickerBusy(false);
      setStickerOpen(false);
      setReanalyzing(false);
      setSaving(false);
      setTask(target);
      const initial = buildInitialDraft(target);
      setBaseline(initial);
      setInitialStartTime(initial.startTime ?? '');
      const saved = loadDraft(`task:edit:${target.taskId}`);
      hydrate(saved ?? initial, saved != null);
      setIsOpen(true);
      sheetRef.current?.present();
    },
  }), [hydrate, loadDraft]);

  const handleDismiss = useCallback(() => {
    setIsOpen(false);
    setStickerOpen(false);
    resetKeyboardOverlap();
  }, [resetKeyboardOverlap]);

  const handleRequestDismiss = useCallback(() => {
    void requestClose(() => sheetRef.current?.dismiss());
  }, [requestClose]);

  const openShopFromSheet = useCallback(() => {
    void requestClose(() => {
      sheetRef.current?.dismiss();
      openStickerShop();
    });
  }, [requestClose]);

  const handleClearRestored = useCallback(() => {
    if (task) clearDraft(`task:edit:${task.taskId}`);
    if (baseline) hydrate(baseline, true);
  }, [baseline, clearDraft, hydrate, task]);

  const applySticker = useCallback(async (code: string | null) => {
    if (!task) return;
    const id = task.taskId;
    setStickerBusy(true);
    await qc.cancelQueries({ queryKey: keys.planning });
    const prevTask = qc.getQueryData<PlanningResponse>(keys.planning)?.tasks.find((t) => t.taskId === id) ?? null;
    qc.setQueryData<PlanningResponse>(keys.planning, (cur) =>
      cur ? updateTaskInPlanning(cur, id, { stickerCode: code }) : cur);
    try {
      const updated = await setSticker(id, code);
      qc.invalidateQueries({ queryKey: keys.planning });
      if (presentedIdRef.current !== id) return;
      setTask(updated);
    } catch (e) {
      qc.setQueryData<PlanningResponse>(keys.planning, (cur) =>
        cur && prevTask ? updateTaskInPlanning(cur, id, { stickerCode: prevTask.stickerCode }) : cur);
      toast.error(getApiErrorMessage(e, '스티커를 바꾸지 못했어요.'));
    } finally {
      if (presentedIdRef.current === id) setStickerBusy(false);
    }
  }, [task, qc, toast]);

  const reanalyze = useCallback(async () => {
    if (!task) return;
    const id = task.taskId;
    setReanalyzing(true);
    try {
      const updated = await reanalyzeTask(id);
      invalidateAfterAi(qc);
      qc.invalidateQueries({ queryKey: keys.planning });
      if (presentedIdRef.current !== id) return;
      setTask(updated);
      const nextScore = updated.aiPriorityScore ?? 0.5;
      setPriorityScore(nextScore);
      setPriorityDirty(false);
      setClearOverride(false);
      setBaseline((prev) => (prev ? { ...prev, priorityScore: nextScore, priorityDirty: false, clearOverride: false } : prev));
      toast.show(`AI 중요도 ${Math.round(nextScore * 100)}점 — 자동 조정으로 반영돼요.`);
    } catch (e) {
      toast.error(getApiErrorMessage(e, 'AI 재분석에 실패했어요.'));
    } finally {
      if (presentedIdRef.current === id) setReanalyzing(false);
    }
  }, [task, qc, toast]);

  // 재분석은 저장과 무관하게 즉시 서버 반영(웹 동일) — 도트 확인창으로 고지하고 진행
  const confirmReanalyze = useCallback(async () => {
    if (!task) return;
    const warning = task.userPriorityScore != null
      ? '\n직접 지정한 중요도는 해제되고 자동 조정으로 돌아가요.'
      : '';
    const ok = await confirm({
      title: 'AI 재분석',
      body: `저장 버튼과 무관하게 지금 바로 적용돼요 (AI ${AI_COSTS.TASK_REANALYZE}점).${warning}`,
      cancelLabel: '취소',
      confirmLabel: '재분석',
    });
    if (ok) {
      void reanalyze();
    }
  }, [task, confirm, reanalyze]);

  const save = useCallback(async () => {
    if (!task) return;
    setSaving(true);
    try {
      const { deadline, noDeadline } = buildDeadlinePayload(deadlineMode, customDeadline);
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim() || null,
        deadline,
        noDeadline,
        estimatedMinutes: useEstimate && estimate ? parseInt(estimate, 10) : null,
        ...buildPriorityPatch(priorityDirty, clearOverride, priorityScore),
        startTime: useStart ? (startTime || null) : null,
      };
      // 루틴 태스크의 카테고리는 서버가 무시 — 루틴 폼에서만 바꾼다
      if (category && !task.routineId) payload.category = category;
      // 원래 고정이었거나 시작시간을 바꾼 경우만 잠금 (웹 EditTaskModal:83 이식)
      payload.isLocked = Boolean(useStart && startTime && (task.isLocked || startTime !== initialStartTime));
      await patchTask(task.taskId, payload);
      qc.invalidateQueries({ queryKey: keys.planning });
      clearDraft(`task:edit:${task.taskId}`);
      setIsOpen(false);
      toast.show('저장했어요.');
      sheetRef.current?.dismiss();
    } catch (e) {
      toast.error(getApiErrorMessage(e, '저장에 실패했어요.'));
    } finally {
      setSaving(false);
    }
  }, [
    task, title, description, deadlineMode, customDeadline, useEstimate, estimate,
    priorityScore, priorityDirty, clearOverride, category, useStart, startTime,
    initialStartTime, qc, clearDraft, toast,
  ]);

  const confirmDelete = useCallback(async () => {
    if (!task) return;
    const ok = await confirm({
      title: '할 일 삭제',
      body: '이 할 일을 삭제할까요?',
      cancelLabel: '취소',
      confirmLabel: '삭제',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteTask(task.taskId);
      qc.invalidateQueries({ queryKey: keys.planning });
      clearDraft(`task:edit:${task.taskId}`);
      setIsOpen(false);
      toast.show('삭제했어요.');
      sheetRef.current?.dismiss();
    } catch (e) {
      toast.error(getApiErrorMessage(e, '삭제에 실패했어요.'));
    }
  }, [task, confirm, qc, clearDraft, toast]);

  const startAfterDeadline = (() => {
    const s = parseDate(useStart ? startTime : null);
    const d = parseDate(deadlineMode === 'CUSTOM' ? customDeadline : null);
    return !!(s && d && s > d);
  })();

  const isUserOverridden = task?.userPriorityScore != null;
  const priorityPinned = priorityDirty || (isUserOverridden && !clearOverride);
  const pinnedValue = priorityDirty
    ? priorityScore
    : (!clearOverride && isUserOverridden ? (task?.userPriorityScore ?? null) : null);
  const hintDeadline = buildDeadlinePayload(deadlineMode, customDeadline).deadline;
  const effectiveHint = effectivePriority({
    userPriorityScore: pinnedValue,
    aiPriorityScore: priorityScore,
    deadline: hintDeadline,
  });

  const selectedCategoryLabel = category ? getCategory(category).label : '선택 안 함';

  return (
    <>
      <PixelSheet
        ref={sheetRef}
        title="태스크 상세"
        closeLabel="태스크 상세 닫기"
        snapPoints={['72%', '95%']}
        onRequestDismiss={handleRequestDismiss}
        onDismiss={handleDismiss}
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
        android_keyboardInputMode="adjustResize"
        extraBottomPadding={keyboardOverlap}
        scrollRef={scrollRef}
        onScrollViewportLayout={onViewportLayout}
      >
        {source.data?.parentTitle ? (
          <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
            상위 아이디어 · {source.data.parentTitle}
          </Text>
        ) : null}
        {restored ? <DraftRestoredStrip onClear={handleClearRestored} /> : null}

        <View testID="task-title-row" style={styles.titleRow}>
          {/* 한글 IME 조합 보호 — uncontrolled, 태스크·복원 버전에만 key 교체 */}
          <PixelField
            key={`title-${task?.taskId ?? 'none'}-${inputVersion}`}
            inSheet
            defaultValue={initialTitle}
            onChangeText={setTitle}
            maxLength={200}
            accessibilityLabel="제목"
            style={styles.titleField}
          />
          <StickerSlot
            ref={slotRef}
            current={task?.stickerCode ?? null}
            open={stickerOpen}
            onToggle={() => setStickerOpen((v) => !v)}
            disabled={stickerBusy}
          />
        </View>
        {stickerOpen ? (
          <StickerTray
            current={task?.stickerCode ?? null}
            onSelect={(code) => {
              void applySticker(code);
              setStickerOpen(false);
              focusSlot();
            }}
            disabled={stickerBusy}
            onOpenShop={openShopFromSheet}
          />
        ) : null}
        <PixelField
          key={`memo-${task?.taskId ?? 'none'}-${inputVersion}`}
          inSheet
          defaultValue={initialDescription}
          onChangeText={setDescription}
          maxLength={1000}
          multiline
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

        <View style={styles.checkBlock}>
          <View style={styles.checkRow}>
            <PixelCheckbox
              checked={useStart}
              onChange={(next) => {
                setUseStart(next);
                if (next && !startTime) setStartTime(initialStartTime || null);
              }}
              label="시작 시간"
            />
            <Text style={[styles.checkLabel, { color: colors.fg, fontFamily: fonts.body }]}>시작 시간</Text>
          </View>
          {useStart && (
            <DateTimeField
              dateLabel="시작 날짜"
              timeLabel="시작 시각"
              value={startTime}
              onChange={setStartTime}
              placeholder="선택 안 함"
              error={startAfterDeadline}
            />
          )}
        </View>
        {startAfterDeadline && (
          <Text accessibilityRole="alert" style={[styles.hint, { color: colors.warnText, fontFamily: fonts.body }]}>
            시작 시간이 마감보다 늦어요.
          </Text>
        )}

        <View style={styles.checkRow}>
          <PixelCheckbox
            checked={useEstimate}
            onChange={(next) => {
              setUseEstimate(next);
              if (next && !estimate) setEstimate('30');
              if (!next) setEstimate('');
            }}
            label="예상(분)"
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

        {task?.routineId ? (
          <View style={styles.routineCat}>
            <Text style={[styles.hint, { color: colors.fg, fontFamily: fonts.body }]}>
              <PixelIcon name={getCategory(task.category).icon} size={12} /> {getCategory(task.category).label}
            </Text>
            <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
              루틴 태스크의 카테고리는 루틴에서 바꿀 수 있어요.
            </Text>
          </View>
        ) : (
          <View style={styles.section}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.sub, fontFamily: fonts.chrome }]}>카테고리</Text>
              <Text style={[styles.labelValue, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                {selectedCategoryLabel}
              </Text>
            </View>
            <View style={styles.catRow}>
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
        )}

        <View style={styles.section}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: colors.sub, fontFamily: fonts.chrome }]}>중요도</Text>
            <Text style={[styles.labelValue, { color: colors.fg, fontFamily: fonts.chrome }]}>
              {Math.round(priorityScore * 100)}점 · 실효 {Math.round(effectiveHint * 100)}점
            </Text>
          </View>
          <PixelMeter
            value={priorityScore}
            onChange={(v) => {
              setPriorityScore(v);
              setPriorityDirty(true);
              setClearOverride(false);
            }}
            accessibilityLabel="중요도"
          />
          <Text style={[styles.hint, { color: priorityPinned ? colors.warnText : colors.sub, fontFamily: fonts.body }]}>
            {priorityPinned
              ? '직접 지정 — 지정값을 바닥으로 지키고, 마감이 다가오면 실효값이 위로 올라가요'
              : `자동 조정 — AI 중요도 ${Math.round((task?.aiPriorityScore ?? 0.5) * 100)}점 + 마감 여유 반영 (움직이면 고정)`}
          </Text>
          {isUserOverridden && !clearOverride && (
            <TextLink
              label="자동 조정으로 되돌리기"
              onPress={() => {
                setPriorityScore(task?.aiPriorityScore ?? 0.5);
                setClearOverride(true);
                setPriorityDirty(false);
              }}
              style={styles.linkStart}
            />
          )}
        </View>

        <View style={styles.aiRow}>
          <View style={[styles.aiAction, styles.linkStart]}>
            <TextLink
              label={reanalyzing ? '재분석 중…' : 'AI 재분석'}
              accessibilityLabel={reanalyzing ? '재분석 중…' : `AI 재분석 (${AI_COSTS.TASK_REANALYZE}점)`}
              disabled={reanalyzeOff}
              onPress={() => { void confirmReanalyze(); }}
            />
            {/* 점수는 링크 이름에 이미 있다 — 두 번 읽히지 않게 숨긴다 */}
            <Text
              testID="reanalyze-cost"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.costInline,
                { color: colors.sub, fontFamily: fonts.chrome, opacity: reanalyzeOff ? TEXT_LINK_DISABLED_OPACITY : 1 },
              ]}
            >
              <PixelIcon name="token" size={11} /> {AI_COSTS.TASK_REANALYZE}점
            </Text>
          </View>

          {task && !task.parentTaskId && (
            <View style={styles.aiAction}>
              <TextLink
                label="AI로 쪼개기"
                accessibilityLabel={`AI로 쪼개기 (${AI_COSTS.SUBTASK_PROPOSAL}점)`}
                onPress={() => {
                  if (remaining < AI_COSTS.SUBTASK_PROPOSAL) {
                    toast.error('오늘 AI 점수가 부족해요.');
                    return;
                  }
                  splitRef.current?.present(task);
                }}
              />
              <Text
                testID="split-cost"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[styles.costInline, { color: colors.sub, fontFamily: fonts.chrome }]}
              >
                <PixelIcon name="token" size={11} /> {AI_COSTS.SUBTASK_PROPOSAL}점
              </Text>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <PixelButton dangerText label="삭제" onPress={() => { void confirmDelete(); }} />
          <PixelButton
            label="저장"
            onPress={save}
            busy={saving}
            disabled={!title.trim() || saving || (deadlineMode === 'CUSTOM' && !customDeadline) || startAfterDeadline}
          />
        </View>
      </PixelSheet>

      <SubtaskProposalSheet ref={splitRef} onCreated={() => sheetRef.current?.dismiss()} />
    </>
  );
});

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  titleField: { flex: 1 },
  section: { gap: 8 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  labelValue: { fontSize: 12, lineHeight: 16 },
  checkBlock: { gap: 8 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  checkLabel: { fontSize: 14, lineHeight: 20, marginRight: 8 },
  estimateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  estimateWrap: { width: 84 },
  estimateInput: { textAlign: 'center' },
  unit: { fontSize: 13 },
  routineCat: { gap: 4 },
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
  hint: { fontSize: 12, lineHeight: 18 },
  // 글자 링크 안쪽 8 + 간격 8 = 이웃 글자 사이 16
  aiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  aiAction: { flexDirection: 'row', alignItems: 'center' },
  linkStart: { marginLeft: -TEXT_LINK_PAD },
  costInline: { fontSize: 12, lineHeight: 16 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
});
