import { type BottomSheetModal } from '@gorhom/bottom-sheet';
import { Fragment, forwardRef, useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import type { TaskResponse, TaskStatus } from '../../api/types';
import { usePlanning } from '../../query/hooks';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelDots from '../common/PixelDots';
import { PixelIcon } from '../common/PixelIcon';
import { PixelSheet } from '../common/PixelSheet';

export type PickedTask = { taskId: string; title: string; status: TaskStatus };

type Props = {
  onPick: (task: PickedTask | null) => void;
};

/** 집중할 태스크 선택 — 서버 실효 우선순위 내림차순 상위 30개 (웹 activeTasks 대응) */
export const TaskPickerSheet = forwardRef<BottomSheetModal, Props>(
  function TaskPickerSheet({ onPick }, ref) {
    const { colors, fonts } = useTheme();
    const planning = usePlanning();

    const candidates = useMemo(() => {
      const tasks = planning.data?.tasks ?? [];
      return tasks
        .filter((t: TaskResponse) => t.status !== 'DONE' && t.status !== 'CANCELLED')
        .sort((a, b) => b.effectivePriority - a.effectivePriority)
        .slice(0, 30);
    }, [planning.data]);

    return (
      <PixelSheet
        ref={ref}
        title="무엇에 집중할까요?"
        closeLabel="태스크 선택 닫기"
        maxHeightRatio={0.62}
        contentPad={20}
        contentStyle={styles.body}
      >
        <Pressable
          onPress={() => onPick(null)}
          accessibilityRole="button"
          accessibilityLabel="태스크 없이 집중"
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: pressed ? colors.chip : 'transparent' },
          ]}
        >
          <Text style={[styles.rowText, { color: colors.sub, fontFamily: fonts.body }]}>
            <PixelIcon name="ban" size={12} /> 태스크 없이 집중
          </Text>
        </Pressable>
        {candidates.map((t) => (
          <Fragment key={t.taskId}>
            <PixelDots />
            <Pressable
              onPress={() => onPick({ taskId: t.taskId, title: t.title, status: t.status })}
              accessibilityRole="button"
              accessibilityLabel={`${t.title} 선택`}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? colors.chip : 'transparent' },
              ]}
            >
              <Text numberOfLines={1} style={[styles.rowText, { color: colors.fg, fontFamily: fonts.body }]}>
                {t.title}
              </Text>
              <Text style={[styles.score, { color: colors.sub, fontFamily: fonts.chrome }]}>
                {Math.round(t.effectivePriority * 100)}점
              </Text>
            </Pressable>
          </Fragment>
        ))}
      </PixelSheet>
    );
  },
);

const styles = StyleSheet.create({
  body: { padding: 20, gap: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 12,
    minHeight: MIN_TOUCH,
    borderRadius: 0,
  },
  rowText: { fontSize: 14, flex: 1 },
  score: { fontSize: 12 },
});
