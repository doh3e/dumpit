import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../src/api/client';
import type { RepeatType, RoutineResponse } from '../src/api/types';
import { useConfirm } from '../src/components/common/ConfirmDialogProvider';
import { DraftRestoredStrip } from '../src/components/common/DraftRestoredStrip';
import { MIN_TOUCH } from '../src/components/common/hit';
import PixelButton from '../src/components/common/PixelButton';
import { PixelCheckbox } from '../src/components/common/PixelCheckbox';
import PixelDots from '../src/components/common/PixelDots';
import { PixelField, PixelPickerField } from '../src/components/common/PixelField';
import PixelFrame from '../src/components/common/PixelFrame';
import { PixelIcon } from '../src/components/common/PixelIcon';
import TabStrip from '../src/components/common/TabStrip';
import { useToast } from '../src/components/common/ToastProvider';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { TimeField } from '../src/components/task/TimeField';
import { useOptionalAccountKey } from '../src/auth/accountKey';
import { readFormDraft } from '../src/draft/formDraft';
import { useDraftGuard } from '../src/draft/useDraftGuard';
import { useContentFrame } from '../src/layout/useContentFrame';
import { useDeleteRoutine, useRoutines, useSaveRoutine, useUserSettings } from '../src/query/routineHooks';
import { categoryChangePrompt } from '../src/routines/categoryChange';
import {
  buildRoutinePayload, emptyRoutineForm, formFromRoutine, validateRoutineForm,
  type RoutineFormState,
} from '../src/routines/payload';
import { MONTHLY_ORDINALS, WEEK_DAYS } from '../src/routines/repeatSummary';
import { TASK_CATEGORIES } from '../src/tasks/constants';
import { parseDate, toLocalDateString } from '../src/tasks/dates';
import { useTheme } from '../src/theme/useTheme';

const REPEAT_TYPES: readonly { id: RepeatType; label: string }[] = [
  { id: 'DAILY', label: '매일' },
  { id: 'WEEKLY', label: '요일' },
  { id: 'MONTHLY', label: '날짜' },
  { id: 'MONTHLY_WEEKDAY', label: '주차' },
];

const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

function toggleNumber(list: number[], value: number): number[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function sameNumbers(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  return sa.every((v, i) => v === sb[i]);
}

function sameRoutineForm(a: RoutineFormState, b: RoutineFormState): boolean {
  return (
    a.name === b.name
    && a.description === b.description
    && a.enabled === b.enabled
    && a.repeatType === b.repeatType
    && sameNumbers(a.daysOfWeek, b.daysOfWeek)
    && sameNumbers(a.daysOfMonth, b.daysOfMonth)
    && a.monthlyWeekOrdinal === b.monthlyWeekOrdinal
    && a.monthlyWeekDay === b.monthlyWeekDay
    && a.runOnLastDayIfMissing === b.runOnLastDayIfMissing
    && a.hasStartTime === b.hasStartTime
    && a.startTime === b.startTime
    && a.hasEndTime === b.hasEndTime
    && a.endTime === b.endTime
    && a.startDate === b.startDate
    && a.endDate === b.endDate
    && a.category === b.category
  );
}

/** 루틴 추가·편집 풀스크린(routine_v2) — 점선 구획 + ㉯ 입력 칸 + 닫기 경고·임시저장 */
export default function RoutineEditScreen() {
  const { colors, fonts } = useTheme();
  const { routineId } = useLocalSearchParams<{ routineId?: string }>();
  const routines = useRoutines();

  const editing = useMemo(
    () => routines.data?.find((r) => r.routineId === routineId) ?? null,
    [routines.data, routineId],
  );

  // 편집 진입인데 대상이 아직 없으면 폼을 만들지 않는다 —
  // 빈 폼으로 저장하면 PATCH 전체 payload가 기존 루틴을 덮어버린다
  if (routineId && !editing) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="루틴 수정" />
        <View style={styles.centered}>
          {routines.isLoading || routines.isFetching ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <>
              <Text style={[styles.notFound, { color: colors.sub, fontFamily: fonts.body }]}>
                루틴을 찾지 못했어요.
              </Text>
              <PixelButton label="돌아가기" secondary onPress={() => router.back()} />
            </>
          )}
        </View>
      </View>
    );
  }

  // key 리마운트 — editing이 뒤늦게 도착해도 폼(uncontrolled 포함)이 확실히 초기화된다
  return <RoutineEditForm key={editing?.routineId ?? 'new'} editing={editing} />;
}

function RoutineEditForm({ editing }: { editing: RoutineResponse | null }) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const toast = useToast();
  const confirm = useConfirm();
  const save = useSaveRoutine();
  const remove = useDeleteRoutine();
  const settings = useUserSettings();
  const accountKey = useOptionalAccountKey();

  const formKey = editing ? `routine:edit:${editing.routineId}` : 'routine:new';
  const [baseline] = useState<RoutineFormState>(() =>
    editing ? formFromRoutine(editing) : emptyRoutineForm(toLocalDateString(new Date())),
  );
  const [initialDraft] = useState<RoutineFormState | null>(() =>
    accountKey ? readFormDraft<RoutineFormState>(accountKey, formKey) : null,
  );

  const [form, setForm] = useState<RoutineFormState>(() => initialDraft ?? baseline);
  const [draftRestored, setDraftRestored] = useState<boolean>(() => initialDraft != null);
  const [initialName, setInitialName] = useState(() => (initialDraft ?? baseline).name);
  const [initialDescription, setInitialDescription] = useState(() => (initialDraft ?? baseline).description);
  const [inputVersion, setInputVersion] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [datePicker, setDatePicker] = useState<'none' | 'start' | 'end'>('none');

  const patch = (p: Partial<RoutineFormState>) => {
    setFormError(null);
    setForm((f) => ({ ...f, ...p }));
  };

  const isDirty = editing
    ? !sameRoutineForm(form, baseline)
    : Boolean(form.name.trim() || form.description.trim());

  const { clearDraft, requestClose } = useDraftGuard<RoutineFormState>({
    formKey,
    enabled: true,
    isDirty,
    snapshot: form,
  });

  const handleClearDraft = () => {
    clearDraft();
    setDraftRestored(false);
    setForm(baseline);
    setInitialName(baseline.name);
    setInitialDescription(baseline.description);
    setInputVersion((v) => v + 1);
    setFormError(null);
  };

  const handleBack = useCallback(() => {
    void requestClose(() => router.back());
  }, [requestClose]);

  // 내용이 있을 때만 하드웨어 뒤로가기를 가로채 닫기 경고 표시
  useEffect(() => {
    if (!isDirty) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack, isDirty]);

  const onPickDate = (event: DateTimePickerEvent, picked?: Date) => {
    const target = datePicker;
    setDatePicker('none');
    if (event.type !== 'set' || !picked || target === 'none') return;
    patch(target === 'start' ? { startDate: toLocalDateString(picked) } : { endDate: toLocalDateString(picked) });
  };

  const timeInvalid = form.hasStartTime && form.hasEndTime && form.endTime <= form.startTime;
  const dateInvalid = Boolean(form.endDate && form.startDate && form.endDate < form.startDate);
  const newRequiredMissing = !editing && (!form.name.trim() || !form.category);

  const onSave = async () => {
    const error = validateRoutineForm(form);
    if (error) {
      setFormError(error);
      return;
    }
    const doSave = (applyCategoryToPast?: boolean) =>
      save.mutate(
        { payload: buildRoutinePayload(form, applyCategoryToPast), routineId: editing?.routineId },
        {
          onSuccess: () => {
            clearDraft();
            router.back();
          },
          onError: (e) => toast.error(getApiErrorMessage(e, '루틴을 저장하지 못했어요.')),
        },
      );

    const prompt = categoryChangePrompt(editing?.category, form.category, Boolean(editing));
    if (!prompt) {
      doSave();
      return;
    }
    const applyPast = await confirm({
      title: prompt.title,
      body: prompt.message,
      cancelLabel: '아니오',
      confirmLabel: '예',
    });
    doSave(applyPast);
  };

  const onDelete = async () => {
    if (!editing) return;
    const ok = await confirm({
      title: '루틴 삭제',
      body: '이미 생성된 태스크는 남아 있어요.',
      cancelLabel: '취소',
      confirmLabel: '삭제',
      danger: true,
    });
    if (!ok) return;
    remove.mutate(editing.routineId, {
      onSuccess: () => {
        clearDraft();
        router.back();
      },
      onError: (e) => toast.error(getApiErrorMessage(e, '루틴을 삭제하지 못했어요.')),
    });
  };

  const endHourLabel = settings.data ? `일과 끝나는 시각(${hh(settings.data.routineEndHour)})` : '일과 끝나는 시각';

  return (
    <View style={styles.screen}>
      <ScreenHeader title={editing ? '루틴 수정' : '새 루틴'} onBack={handleBack} />

      <ScrollView
        contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 36 }]}
        keyboardShouldPersistTaps="handled"
      >
        {draftRestored ? <DraftRestoredStrip onClear={handleClearDraft} /> : null}

        <View style={styles.section}>
          <PixelField
            key={`name-${inputVersion}`}
            surface="page"
            label="이름 *"
            defaultValue={initialName}
            onChangeText={(v) => patch({ name: v })}
            maxLength={200}
            placeholder="예: 아침 스트레칭"
            accessibilityLabel="루틴 이름"
          />
          <PixelField
            key={`desc-${inputVersion}`}
            surface="page"
            label="메모 (선택)"
            defaultValue={initialDescription}
            onChangeText={(v) => patch({ description: v })}
            maxLength={1000}
            multiline
            numberOfLines={2}
            placeholder="루틴 설명"
            accessibilityLabel="루틴 메모"
          />
          <View style={styles.fieldGroup}>
            <Text style={[styles.sectionLabel, { color: colors.sub, fontFamily: fonts.chrome }]}>
              카테고리 *
            </Text>
            <View style={styles.chipRow}>
              {TASK_CATEGORIES.map((c) => {
                const selected = form.category === c.value;
                return (
                  <Pressable
                    key={c.value}
                    onPress={() => patch({ category: c.value })}
                    accessibilityRole="button"
                    accessibilityLabel={c.label}
                    accessibilityState={{ selected }}
                    style={styles.chipTarget}
                  >
                    {selected ? (
                      <PixelFrame color={colors.pxLine} style={[styles.chipBox, { backgroundColor: colors.accentSoft }]}>
                        <PixelIcon name={c.icon} size={14} />
                        <Text style={[styles.chipText, { color: colors.onAccentSoft, fontFamily: fonts.displayBold }]}>
                          {c.label}
                        </Text>
                      </PixelFrame>
                    ) : (
                      <View style={[styles.chipBox, styles.chipIdle, { backgroundColor: colors.card, borderBottomColor: colors.sub }]}>
                        <PixelIcon name={c.icon} size={14} />
                        <Text style={[styles.chipText, { color: colors.fg, fontFamily: fonts.display }]}>
                          {c.label}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <PixelDots />

        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.sub, fontFamily: fonts.chrome }]}>반복</Text>
          <TabStrip
            tabs={REPEAT_TYPES}
            value={form.repeatType}
            onChange={(id) => patch({ repeatType: id })}
            label="반복"
          />

          {form.repeatType === 'WEEKLY' && (
            <View style={styles.chipRow}>
              {WEEK_DAYS.map((d) => {
                const selected = form.daysOfWeek.includes(d.value);
                return (
                  <Pressable
                    key={d.value}
                    onPress={() => patch({ daysOfWeek: toggleNumber(form.daysOfWeek, d.value) })}
                    accessibilityRole="button"
                    accessibilityLabel={d.label}
                    accessibilityState={{ selected }}
                    style={styles.dayTarget}
                  >
                    {selected ? (
                      <PixelFrame color={colors.pxLine} style={[styles.dayCell, { backgroundColor: colors.accentSoft }]}>
                        <Text style={[styles.dayText, { color: colors.onAccentSoft, fontFamily: fonts.displayBold }]}>
                          {d.label}
                        </Text>
                      </PixelFrame>
                    ) : (
                      <View style={[styles.dayCell, styles.chipIdle, { backgroundColor: colors.card, borderBottomColor: colors.sub }]}>
                        <Text style={[styles.dayText, { color: colors.fg, fontFamily: fonts.display }]}>
                          {d.label}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}

          {form.repeatType === 'MONTHLY' && (
            <>
              <View style={styles.dayGrid}>
                {MONTH_DAYS.map((day) => {
                  const selected = form.daysOfMonth.includes(day);
                  return (
                    <Pressable
                      key={day}
                      onPress={() => patch({ daysOfMonth: toggleNumber(form.daysOfMonth, day) })}
                      accessibilityRole="button"
                      accessibilityLabel={`${day}일`}
                      accessibilityState={{ selected }}
                      style={styles.monthTarget}
                    >
                      {selected ? (
                        <PixelFrame color={colors.pxLine} style={[styles.monthCell, { backgroundColor: colors.accentSoft }]}>
                          <Text style={[styles.dayText, { color: colors.onAccentSoft, fontFamily: fonts.chrome }]}>
                            {day}
                          </Text>
                        </PixelFrame>
                      ) : (
                        <View style={[styles.monthCell, styles.chipIdle, { backgroundColor: colors.card, borderBottomColor: colors.sub }]}>
                          <Text style={[styles.dayText, { color: colors.fg, fontFamily: fonts.chrome }]}>
                            {day}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.checkRow}>
                <PixelCheckbox
                  tone="fg"
                  checked={form.runOnLastDayIfMissing}
                  onChange={(v) => patch({ runOnLastDayIfMissing: v })}
                  label="없는 날짜는 말일에 실행"
                />
                <Text style={[styles.checkLabel, { color: colors.fg, fontFamily: fonts.body }]}>
                  없는 날짜는 말일에 실행 (예: 31일 → 2월 28일)
                </Text>
              </View>
            </>
          )}

          {form.repeatType === 'MONTHLY_WEEKDAY' && (
            <>
              <View style={styles.chipRow}>
                {MONTHLY_ORDINALS.map((o) => {
                  const selected = form.monthlyWeekOrdinal === o.value;
                  return (
                    <Pressable
                      key={o.value}
                      onPress={() => patch({ monthlyWeekOrdinal: o.value })}
                      accessibilityRole="button"
                      accessibilityLabel={o.label}
                      accessibilityState={{ selected }}
                      style={styles.chipTarget}
                    >
                      {selected ? (
                        <PixelFrame color={colors.pxLine} style={[styles.chipBox, { backgroundColor: colors.accentSoft }]}>
                          <Text style={[styles.chipText, { color: colors.onAccentSoft, fontFamily: fonts.displayBold }]}>
                            {o.label}
                          </Text>
                        </PixelFrame>
                      ) : (
                        <View style={[styles.chipBox, styles.chipIdle, { backgroundColor: colors.card, borderBottomColor: colors.sub }]}>
                          <Text style={[styles.chipText, { color: colors.fg, fontFamily: fonts.display }]}>
                            {o.label}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.chipRow}>
                {WEEK_DAYS.map((d) => {
                  const selected = form.monthlyWeekDay === d.value;
                  return (
                    <Pressable
                      key={d.value}
                      onPress={() => patch({ monthlyWeekDay: d.value })}
                      accessibilityRole="button"
                      accessibilityLabel={d.label}
                      accessibilityState={{ selected }}
                      style={styles.dayTarget}
                    >
                      {selected ? (
                        <PixelFrame color={colors.pxLine} style={[styles.dayCell, { backgroundColor: colors.accentSoft }]}>
                          <Text style={[styles.dayText, { color: colors.onAccentSoft, fontFamily: fonts.displayBold }]}>
                            {d.label}
                          </Text>
                        </PixelFrame>
                      ) : (
                        <View style={[styles.dayCell, styles.chipIdle, { backgroundColor: colors.card, borderBottomColor: colors.sub }]}>
                          <Text style={[styles.dayText, { color: colors.fg, fontFamily: fonts.display }]}>
                            {d.label}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </View>

        <PixelDots />

        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.sub, fontFamily: fonts.chrome }]}>시각</Text>
          <View style={styles.checkRow}>
            <PixelCheckbox
              tone="fg"
              checked={form.hasStartTime}
              onChange={(v) => patch({ hasStartTime: v, ...(v ? {} : { hasEndTime: false }) })}
              label="시작 시각 지정"
            />
            <Text style={[styles.checkLabel, { color: colors.fg, fontFamily: fonts.body }]}>
              시작 시각 지정
            </Text>
          </View>
          {form.hasStartTime && (
            <>
              <TimeField
                surface="page"
                label="시작"
                value={form.startTime}
                onChange={(v) => patch({ startTime: v })}
                accessibilityLabel="시작 시각"
              />
              <View style={styles.checkRow}>
                <PixelCheckbox
                  tone="fg"
                  checked={form.hasEndTime}
                  onChange={(v) => patch({ hasEndTime: v })}
                  label="종료(마감) 시각 지정"
                />
                <Text style={[styles.checkLabel, { color: colors.fg, fontFamily: fonts.body }]}>
                  종료(마감) 시각 지정
                </Text>
              </View>
              {form.hasEndTime && (
                <TimeField
                  surface="page"
                  label="마감"
                  value={form.endTime}
                  onChange={(v) => patch({ endTime: v })}
                  accessibilityLabel="종료 시각"
                />
              )}
            </>
          )}
          {timeInvalid ? (
            <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.warnText, fontFamily: fonts.body }]}>
              종료 시간은 시작 시간 이후로 설정해주세요.
            </Text>
          ) : (
            <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
              {form.hasStartTime
                ? form.hasEndTime
                  ? '시작~종료로 잠긴 일정이 만들어져요.'
                  : `시작 시각으로 생성되고 마감은 ${endHourLabel}이에요.`
                : `오늘 안에 완료 · ${endHourLabel} 마감으로 만들어져요.`}
            </Text>
          )}
        </View>

        <PixelDots />

        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.sub, fontFamily: fonts.chrome }]}>기간</Text>
          <View style={styles.dateRow}>
            <PixelPickerField
              surface="page"
              label="시작일"
              value={form.startDate}
              onPress={() => setDatePicker('start')}
              accessibilityLabel={`시작일 ${form.startDate}`}
              style={styles.dateField}
            />
            <PixelPickerField
              surface="page"
              label="종료일"
              value={form.endDate || null}
              placeholder="끝없이"
              error={dateInvalid}
              onPress={() => setDatePicker('end')}
              accessibilityLabel={`종료일 ${form.endDate || '끝없이'}`}
              style={styles.dateField}
            />
            {!!form.endDate && (
              <Pressable
                onPress={() => patch({ endDate: '' })}
                accessibilityRole="button"
                accessibilityLabel="종료일 지우기"
                style={({ pressed }) => [
                  styles.clearBtn,
                  { backgroundColor: pressed ? colors.chip : 'transparent' },
                ]}
              >
                <Text style={[styles.clearText, { color: colors.sub, fontFamily: fonts.chrome }]}>×</Text>
              </Pressable>
            )}
          </View>
          {dateInvalid ? (
            <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.warnText, fontFamily: fonts.body }]}>
              종료일은 시작일 이후여야 해요.
            </Text>
          ) : null}
        </View>

        <PixelDots />

        {formError ? (
          <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.warnText, fontFamily: fonts.body }]}>
            {formError}
          </Text>
        ) : null}

        {newRequiredMissing ? (
          <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
            이름과 카테고리를 입력하면 저장할 수 있어요.
          </Text>
        ) : null}

        <View style={styles.footer}>
          <PixelButton
            label={editing ? '저장' : '루틴 만들기'}
            block
            onPress={() => { void onSave(); }}
            busy={save.isPending}
            disabled={save.isPending || remove.isPending || newRequiredMissing}
          />
          {editing ? (
            <Pressable
              onPress={remove.isPending || save.isPending ? undefined : () => { void onDelete(); }}
              disabled={remove.isPending || save.isPending}
              accessibilityRole="button"
              accessibilityLabel="삭제"
              accessibilityState={{ disabled: remove.isPending || save.isPending }}
              style={({ pressed }) => [
                styles.deleteBtn,
                { backgroundColor: pressed ? colors.chip : 'transparent', opacity: remove.isPending ? 0.5 : 1 },
              ]}
            >
              <Text style={[styles.deleteLabel, { color: colors.dangerText, fontFamily: fonts.displayBold }]}>
                삭제
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {datePicker !== 'none' && (
        <DateTimePicker
          value={parseDate(`${(datePicker === 'start' ? form.startDate : form.endDate) || form.startDate}T00:00`) ?? new Date()}
          mode="date"
          onChange={onPickDate}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  notFound: { fontSize: 14 },
  body: { padding: 16, gap: 16 },
  section: { gap: 10 },
  fieldGroup: { gap: 6 },
  sectionLabel: { fontSize: 12, lineHeight: 16 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipTarget: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  chipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 36,
    borderRadius: 0,
  },
  chipIdle: { borderBottomWidth: 2 },
  chipText: { fontSize: 13, lineHeight: 18 },
  dayTarget: { minHeight: MIN_TOUCH, minWidth: 40, justifyContent: 'center' },
  dayCell: {
    minWidth: 40,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  monthTarget: { minHeight: 40, minWidth: 40, justifyContent: 'center' },
  monthCell: {
    width: 40,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  dayText: { fontSize: 12, lineHeight: 16 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkLabel: { fontSize: 13, lineHeight: 19, flex: 1, flexShrink: 1 },
  hint: { fontSize: 12, lineHeight: 18 },
  errorText: { fontSize: 12, lineHeight: 18 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateField: { flex: 1, minWidth: 0 },
  clearBtn: {
    width: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  clearText: { fontSize: 18, lineHeight: 20 },
  footer: { gap: 8 },
  deleteBtn: {
    alignSelf: 'center',
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  deleteLabel: { fontSize: 14, lineHeight: 20, textDecorationLine: 'underline' },
});
