import { Fragment, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PlanningSections, TaskResponse, TaskStatus } from '../../api/types';
import { HOME } from '../../layout/homeMetrics';
import { TASK_TABS, countOpen, doneToday, tabRows, type TaskTabId } from '../../tasks/taskTabs';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH, type PressOrigin } from '../common/hit';
import PixelDots from '../common/PixelDots';
import PixelGlyph from '../common/PixelGlyph';
import TabStrip from '../common/TabStrip';
import { TaskRow } from './TaskRow';

const MORE_LINE = 18;

type Props = {
  sections: PlanningSections;
  onToggle: (task: TaskResponse, next: TaskStatus, pos?: PressOrigin) => void;
  onPressTask: (task: TaskResponse) => void;
  onOpenCalendar: () => void;
  /** 마감 글자·오늘 끝낸 일의 기준 시계(useMinuteClock) */
  now: Date;
  /** 라우트 파라미터로 들어온 탭 — TASK_TABS에 없으면 무시한다 */
  initialTab?: string;
  /** 바뀔 때마다 initialTab을 다시 적용한다(같은 탭으로 거듭 돌아오는 경우) */
  initialTabKey?: string;
};

/**
 * "해야 할 일" 목록 — 상자 없이 행 사이 점선만 둔다(설계 §2-2, 웹 TaskListCard와 같은 규칙).
 * 부모 좌우 여백 16을 상쇄해 행 누름 영역이 화면 끝까지 닿는다.
 */
export function TaskListCard({ sections, onToggle, onPressTask, onOpenCalendar, now, initialTab, initialTabKey }: Props) {
  const { colors, fonts } = useTheme();
  const requested = TASK_TABS.find((t) => t.id === initialTab)?.id;
  const [tab, setTab] = useState<TaskTabId>(requested ?? 'today');
  // 렌더 중 이전 값과 비교해 적용한다(효과로 하면 첫 화면이 '오늘'로 한 프레임 깜빡인다)
  const [applied, setApplied] = useState({ tab: initialTab, key: initialTabKey });
  if (applied.tab !== initialTab || applied.key !== initialTabKey) {
    setApplied({ tab: initialTab, key: initialTabKey });
    if (requested) setTab(requested);
  }
  const [doneOpen, setDoneOpen] = useState(false);
  const rows = useMemo(() => tabRows(sections, tab), [sections, tab]);
  const doneRows = useMemo(() => doneToday(sections, now), [sections, now]);
  const count = countOpen(rows);
  const moreLabel = `오늘 끝낸 일 ${doneRows.length}개 보기`;

  return (
    <View testID="home-tasks" style={styles.root}>
      {/* 48dp 머리줄의 아래 11dp가 탭 띠 스크롤러와 겹친다 — 달력 버튼이 그 겹침을 갖고(zIndex) 나머지는 탭에 넘긴다(box-none) */}
      <View testID="home-tasks-head" pointerEvents="box-none" style={styles.head}>
        <View accessible accessibilityRole="header" accessibilityLabel={`해야 할 일 ${count}`} style={styles.heading}>
          <Text style={[styles.headText, { fontFamily: fonts.displayBold, color: colors.fg }]}>해야 할 일</Text>
          <Text style={[styles.headText, styles.count, { fontFamily: fonts.chrome, color: colors.sub }]}>{String(count)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="달력 보기"
          onPress={onOpenCalendar}
          style={({ pressed }) => [styles.calendar, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
        >
          <PixelGlyph name="calendar" size={24} />
        </Pressable>
      </View>

      <View testID="home-tabs" style={styles.tabs}>
        <TabStrip tabs={TASK_TABS} value={tab} onChange={setTab} label="할 일 날짜 필터" />
      </View>

      {rows.length === 0 ? (
        // 탭 띠 스크롤러 아래 6dp와 겹치므로 터치를 받지 않는다
        <View pointerEvents="none" style={styles.empty}>
          <Text style={[styles.emptyText, { fontFamily: fonts.body, color: colors.sub }]}>이 칸엔 할 일이 없어요.</Text>
        </View>
      ) : (
        rows.map(({ task, overdue, child }, i) => (
          <Fragment key={task.taskId}>
            {i > 0 ? <PixelDots dot={HOME.rowDivider} style={styles.dots} /> : null}
            <TaskRow task={task} overdue={overdue} child={child} onToggle={onToggle} onPress={onPressTask} now={now} />
          </Fragment>
        ))
      )}

      {doneRows.length > 0 ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={moreLabel}
            accessibilityState={{ expanded: doneOpen }}
            onPress={() => setDoneOpen((open) => !open)}
            style={styles.more}
          >
            {({ pressed }) => (
              <Text style={[styles.moreText, { fontFamily: fonts.body, color: pressed ? colors.fg : colors.sub }]}>
                {moreLabel}
              </Text>
            )}
          </Pressable>
          {doneOpen
            ? doneRows.map((task, i) => (
              <Fragment key={task.taskId}>
                {i > 0 ? <PixelDots dot={HOME.rowDivider} style={styles.dots} /> : null}
                <TaskRow task={task} onToggle={onToggle} onPress={onPressTask} now={now} />
              </Fragment>
            ))
            : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { marginHorizontal: -16 },
  // 보이는 높이 = 48 − 9 − 9 = HOME.listHeadHeight
  head: {
    height: MIN_TOUCH,
    marginTop: HOME.listHeadTop - 9,
    marginBottom: -9,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 1,
  },
  heading: { flexDirection: 'row', alignItems: 'baseline' },
  headText: { fontSize: 16, lineHeight: 21 },
  count: { marginLeft: 8 },
  calendar: { width: MIN_TOUCH, height: MIN_TOUCH, marginRight: -7, alignItems: 'center', justifyContent: 'center' },
  // 48dp 스크롤러에서 시안 띠 32(HOME.tabBand) 바깥 8씩을 뺀다. TabStrip이 그리는 띠는 36이라 위아래 2씩 더 보인다.
  tabs: { marginTop: HOME.tabTop - 8, marginBottom: HOME.tabBottom - 8, marginHorizontal: 16 },
  dots: { marginHorizontal: 16 },
  empty: { paddingVertical: 14, paddingHorizontal: 18 },
  emptyText: { fontSize: 13, lineHeight: 19 },
  // 시안 .more는 행 아래 8에 글자가 온다 — 48dp 상자 가운데 글자에 맞춰 위로 당긴다
  more: {
    minHeight: MIN_TOUCH,
    marginTop: 8 - (MIN_TOUCH - MORE_LINE) / 2,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  moreText: { fontSize: 12, lineHeight: MORE_LINE },
});
