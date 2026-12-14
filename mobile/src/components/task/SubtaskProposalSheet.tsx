import { type BottomSheetModal, type BottomSheetScrollViewMethods } from '@gorhom/bottom-sheet';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View, type NativeMethods } from 'react-native';
import { getApiErrorMessage } from '../../api/client';
import { confirmSplit, proposeSplit } from '../../api/tasks';
import type { TaskResponse } from '../../api/types';
import { useSheetKeyboardOverlap } from '../../layout/useSheetKeyboardOverlap';
import { invalidateAfterAi } from '../../query/hooks';
import { keys } from '../../query/keys';
import { AI_COSTS } from '../../tasks/constants';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import { PixelCheckbox } from '../common/PixelCheckbox';
import PixelDots from '../common/PixelDots';
import { PixelField } from '../common/PixelField';
import { PixelIcon } from '../common/PixelIcon';
import { PixelSheet } from '../common/PixelSheet';
import { useToast } from '../common/ToastProvider';

export type SubtaskProposalSheetHandle = { present(task: TaskResponse): void };

type Item = { include: boolean; title: string; description: string | null; estimate: string };

type Props = { onCreated: () => void };

/** AI 서브태스크 분해 — 제안(3점) 받아 편집·선택 후 확정 생성 (웹 SubtaskProposalModal 이식) */
export const SubtaskProposalSheet = forwardRef<SubtaskProposalSheetHandle, Props>(
  function SubtaskProposalSheet({ onCreated }, ref) {
    const { colors, fonts } = useTheme();
    const toast = useToast();
    const qc = useQueryClient();
    const sheetRef = useRef<BottomSheetModal>(null);
    const scrollRef = useRef<(BottomSheetScrollViewMethods & NativeMethods) | null>(null);
    const { keyboardOverlap, onViewportLayout, resetKeyboardOverlap } = useSheetKeyboardOverlap(scrollRef);
    const presentedIdRef = useRef<string | null>(null);

    const [task, setTask] = useState<TaskResponse | null>(null);
    const [items, setItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async (target: TaskResponse) => {
      const id = target.taskId;
      setLoading(true);
      setItems([]);
      try {
        const res = await proposeSplit(id);
        invalidateAfterAi(qc);
        if (presentedIdRef.current !== id) return;   // 늦은 응답 — 다른 태스크로 재열림
        setItems(res.subtasks.map((s) => ({
          include: true,
          title: s.title,
          description: s.description ?? null,
          estimate: s.estimatedMinutes != null ? String(s.estimatedMinutes) : '',
        })));
      } catch (e) {
        if (presentedIdRef.current !== id) return;
        toast.error(getApiErrorMessage(e, 'AI 제안을 받지 못했어요.'));
        sheetRef.current?.dismiss();
      } finally {
        if (presentedIdRef.current === id) setLoading(false);
      }
    }, [qc, toast]);

    useImperativeHandle(ref, () => ({
      present(target: TaskResponse) {
        presentedIdRef.current = target.taskId;
        setSaving(false);
        setTask(target);
        sheetRef.current?.present();
        load(target);
      },
    }), [load]);

    const selected = items.filter((i) => i.include && i.title.trim());

    const create = useCallback(async () => {
      if (!task || selected.length === 0) return;
      setSaving(true);
      try {
        await confirmSplit(task.taskId, selected.map((s) => ({
          title: s.title.trim(),
          description: s.description?.trim() || null,
          estimatedMinutes: s.estimate ? parseInt(s.estimate, 10) : null,
        })));
        qc.invalidateQueries({ queryKey: keys.planning });
        toast.show(`하위 할 일 ${selected.length}개를 추가했어요`);
        sheetRef.current?.dismiss();
        onCreated();
      } catch (e) {
        toast.error(getApiErrorMessage(e, '서브태스크 생성에 실패했어요.'));
      } finally {
        setSaving(false);
      }
    }, [task, selected, qc, toast, onCreated]);

    const patchItem = (idx: number, patch: Partial<Item>) =>
      setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

    return (
      <PixelSheet
        ref={sheetRef}
        title="AI로 쪼개기"
        titlePrefix={<PixelIcon name="puzzle" size={16} />}
        titleSuffix={(
          <Text style={{ color: colors.sub, fontSize: 12, fontFamily: fonts.chrome }}>
            {' '}<PixelIcon name="token" size={11} /> {AI_COSTS.SUBTASK_PROPOSAL}점
          </Text>
        )}
        closeLabel="서브태스크 제안 닫기"
        snapPoints={['65%']}
        android_keyboardInputMode="adjustResize"
        keyboardBehavior={Platform.OS === 'android' ? 'fillParent' : undefined}
        keyboardBlurBehavior={Platform.OS === 'android' ? 'restore' : undefined}
        onDismiss={resetKeyboardOverlap}
        extraBottomPadding={keyboardOverlap}
        scrollRef={scrollRef}
        onScrollViewportLayout={onViewportLayout}
      >
        {task && (
          <Text style={[styles.parent, { color: colors.sub, fontFamily: fonts.body }]} numberOfLines={1}>
            {task.title}
          </Text>
        )}

        {loading && (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.accentFill} />
            <Text style={[styles.loadingText, { color: colors.sub, fontFamily: fonts.body }]}>
              AI가 잘게 쪼개는 중…
            </Text>
          </View>
        )}

        {items.map((item, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? <PixelDots /> : null}
            <View style={styles.item}>
              <PixelCheckbox
                checked={item.include}
                onChange={(next) => patchItem(idx, { include: next })}
                label={`${item.title} 포함`}
              />
              <View style={styles.itemBody}>
                <PixelField
                  key={`st-${task?.taskId ?? 'none'}-${idx}`}
                  inSheet
                  defaultValue={item.title}
                  onChangeText={(v) => patchItem(idx, { title: v })}
                  maxLength={200}
                  accessibilityLabel="서브태스크 제목"
                  inputStyle={styles.itemInput}
                />
                {item.description ? (
                  <Text style={[styles.itemDesc, { color: colors.sub, fontFamily: fonts.body }]} numberOfLines={2}>
                    {item.description}
                  </Text>
                ) : null}
              </View>
              <PixelField
                inSheet
                value={item.estimate}
                onChangeText={(v) => patchItem(idx, { estimate: v.replace(/[^0-9]/g, '') })}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="분"
                accessibilityLabel="예상 분"
                style={styles.estimateWrap}
                inputStyle={styles.estimateInput}
              />
            </View>
          </Fragment>
        ))}

        {!loading && items.length > 0 && (
          <PixelButton
            label={`${selected.length}개 만들기`}
            block
            onPress={create}
            busy={saving}
            disabled={selected.length === 0 || saving}
            style={styles.submitBtn}
          />
        )}
      </PixelSheet>
    );
  },
);

const styles = StyleSheet.create({
  parent: { fontSize: 12, lineHeight: 18 },
  loading: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  loadingText: { fontSize: 13 },
  item: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 6 },
  itemBody: { flex: 1, gap: 4 },
  itemInput: { fontSize: 13 },
  itemDesc: { fontSize: 12, lineHeight: 16 },
  estimateWrap: { width: 60 },
  estimateInput: { fontSize: 13, textAlign: 'center' },
  submitBtn: { marginTop: 8 },
});
