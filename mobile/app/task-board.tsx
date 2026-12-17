import { Stack, router } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, SectionList, StyleSheet, Text, View } from 'react-native';
import { getApiErrorMessage } from '../src/api/client';
import type { PlanningSections, TaskResponse, TaskStatus } from '../src/api/types';
import { TaskRow } from '../src/components/home/TaskRow';
import { useToast } from '../src/components/common/ToastProvider';
import { TaskDetailSheet, type TaskDetailSheetHandle } from '../src/components/task/TaskDetailSheet';
import { usePlanning, useToggleTask } from '../src/query/hooks';
import { useContentFrame } from '../src/layout/useContentFrame';
import { sortByDeadline, sortTasks } from '../src/tasks/grouping';
import { useTheme } from '../src/theme/useTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const BOARD_SECTIONS: { key: keyof PlanningSections; title: string }[] = [
  { key: 'overdue', title: '마감 지남' },
  { key: 'today', title: '오늘' },
  { key: 'tomorrow', title: '내일' },
  { key: 'next7Days', title: '일주일 내' },
  { key: 'later', title: '그 외' },
  { key: 'someday', title: '언젠가' },
  { key: 'recentDone', title: '완료 (최근 3일)' },
];

type SortMode = 'priority' | 'deadline';

const SORT_OPTIONS: { id: SortMode; label: string }[] = [
  { id: 'priority', label: '중요도순' },
  { id: 'deadline', label: '마감순' },
];

/** 태스크 전체 보드 — 7개 버킷 조망 (웹 TaskBoardModal 대응) */
export default function TaskBoardScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const toast = useToast();
  const planning = usePlanning();
  const toggle = useToggleTask();
  const detailRef = useRef<TaskDetailSheetHandle>(null);
  const [sortMode, setSortMode] = useState<SortMode>('priority');

  const sections = useMemo(() => {
    const s = planning.data?.sections;
    if (!s) return [];
    return BOARD_SECTIONS.map(({ key, title }) => ({
      key,
      title,
      // overdue는 항상 마감순 (웹 패리티)
      data: key === 'overdue' ? sortByDeadline(s[key]) : sortTasks(s[key], sortMode),
    }));
  }, [planning.data, sortMode]);

  const onToggle = useCallback(
    (task: TaskResponse, next: TaskStatus) => {
      toggle.mutate(
        { taskId: task.taskId, status: next },
        { onError: (e) => toast.error(getApiErrorMessage(e, '상태 변경에 실패했어요.')) },
      );
    },
    [toggle, toast],
  );

  const onPressTask = useCallback((task: TaskResponse) => detailRef.current?.present(task), []);

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <View style={styles.header}>
        <View style={[styles.titleRow, frame]}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="뒤로"
            hitSlop={8}
            style={({ pressed }) => [styles.back, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
          >
            <Text style={[styles.backText, { color: colors.fg, fontFamily: fonts.displayBold }]}>←</Text>
          </Pressable>
          <Text style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>태스크 전체</Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={[styles.sort, frame]}
        >
          {SORT_OPTIONS.map((option) => (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: sortMode === option.id }}
              onPress={() => setSortMode(option.id)}
              style={({ pressed }) => [
                styles.sortOption,
                { backgroundColor: pressed ? colors.chip : 'transparent' },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.sortLabel,
                  {
                    fontFamily: fonts.chrome,
                    color: sortMode === option.id ? colors.fg : colors.subOnChip,
                  },
                ]}
              >
                {option.label}
              </Text>
              <View
                accessible={false}
                style={[
                  styles.sortMarker,
                  {
                    backgroundColor: sortMode === option.id ? colors.accentText : 'transparent',
                  },
                ]}
              />
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(t) => t.taskId}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[{ padding: 16, paddingBottom: insets.bottom + 24 }, frame]}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              {section.title}
            </Text>
            <Text style={[styles.sectionCount, { fontFamily: fonts.chrome, color: section.data.length ? colors.accentText : colors.sub }]}>
              {section.data.length}
            </Text>
          </View>
        )}
        renderSectionFooter={({ section }) =>
          section.data.length === 0 ? (
            <View style={[styles.emptyBox, { borderColor: colors.line }]}>
              <Text style={[styles.emptyText, { color: colors.sub, fontFamily: fonts.body }]}>비어 있어요.</Text>
            </View>
          ) : null
        }
        renderItem={({ item, section }) => (
          <TaskRow
            task={item}
            overdue={section.key === 'overdue'}
            child={!!item.parentTaskId}
            onToggle={onToggle}
            onPress={onPressTask}
          />
        )}
      />

      <TaskDetailSheet ref={detailRef} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingVertical: 8,
  },
  titleRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 16,
  },
  // 머리줄 규칙: ←(아이콘 자리 24)의 보이는 왼쪽이 본문 16 선에 오게 48 상자를 당긴다
  back: { minWidth: 48, minHeight: 48, marginLeft: -12, borderRadius: 0, alignItems: 'center', justifyContent: 'center' }, // spacing-ok: 48 상자 가운데 놓인 ← 글자(fontSize 20, 24 칸)의 좌우 여백을 상쇄하는 터치 보정 음수 margin
  backText: { fontSize: 20 },
  title: { fontSize: 17, flex: 1, minWidth: 0 },
  sort: { gap: 4, paddingHorizontal: 16 },
  sortOption: {
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    borderRadius: 0,
  },
  sortLabel: { fontSize: 12 },
  sortMarker: { width: 18, height: 2 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, marginBottom: 4 },
  sectionTitle: { fontSize: 14 },
  sectionCount: { fontSize: 12 },
  emptyBox: {
    borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 0,
    paddingVertical: 16, alignItems: 'center',
  },
  emptyText: { fontSize: 12 },
});
