import { Fragment, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CalendarEvent } from '../../api/calendar';
import type { TaskResponse } from '../../api/types';
import { bucketByDay, buildMonthCells } from '../../tasks/calendarGrid';
import { importTitle } from '../../tasks/calendarImport';
import { formatTime } from '../../tasks/dates';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelDots from '../common/PixelDots';
import PixelMark from '../common/PixelMark';

export type ImportState = 'idle' | 'busy' | 'done';

type Props = {
  year: number;
  /** 0부터 */
  month: number;
  today: Date;
  tasks: TaskResponse[];
  events: CalendarEvent[];
  selectedDay: number | null;
  onSelectDay(day: number): void;
  onPrevMonth(): void;
  onNextMonth(): void;
  importStateOf?(event: CalendarEvent): ImportState;
  onImport?(event: CalendarEvent): void;
};

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const HEAD = 48;
const BAND = 36;
const CELL = 48;
const BOX = 32;
// 날짜 칸이 360dp에서 48dp(320dp에서 44dp) 이상이 되도록 격자만 시트 내용 좌우 여백(16)에서 12씩 밖으로 낸다(남는 여백 4)
const GRID_BLEED = 12;

function eventTime(event: CalendarEvent): string {
  const start = formatTime(event.start);
  const end = formatTime(event.end);
  if (start && end) return `${start} ~ ${end}`;
  return start ?? end ?? '';
}

// API를 모른다 — 가져오기 상태는 importStateOf가 정한다(웹 calendar/CalendarView.jsx와 같은 구조)
export function CalendarView({
  year,
  month,
  today,
  tasks,
  events,
  selectedDay,
  onSelectDay,
  onPrevMonth,
  onNextMonth,
  importStateOf,
  onImport,
}: Props) {
  const { colors, fonts } = useTheme();
  const weeks = useMemo(() => {
    const cells = buildMonthCells(year, month);
    // 백분율 폭을 7번 더하면 Yoga 반올림으로 토요일이 다음 줄로 넘어갈 수 있다.
    return Array.from({ length: Math.ceil(cells.length / 7) }, (_, week) =>
      WEEKDAYS.map((_, col) => cells[week * 7 + col] ?? null),
    );
  }, [year, month]);
  const tasksByDay = useMemo(() => bucketByDay(tasks, (task) => task.deadline, year, month), [tasks, year, month]);
  const eventsByDay = useMemo(() => bucketByDay(events, (event) => event.start, year, month), [events, year, month]);

  const todayDay = today.getFullYear() === year && today.getMonth() === month ? today.getDate() : null;
  const hasItems = (day: number) => tasksByDay.has(day) || eventsByDay.has(day);
  const shownDay = selectedDay !== null && hasItems(selectedDay) ? selectedDay : null;
  const stateOf = (event: CalendarEvent): ImportState => importStateOf?.(event) ?? 'idle';

  const importEvent = (event: CalendarEvent) => {
    if (stateOf(event) !== 'idle') return;
    onImport?.(event);
  };

  const renderDay = (day: number) => {
    const dayTasks = tasksByDay.get(day);
    const dayEvents = eventsByDay.get(day);
    const has = Boolean(dayTasks || dayEvents);
    const isToday = day === todayDay;
    const selected = has && day === shownDay;
    const label = `${month + 1}월 ${day}일${dayTasks ? `, 할 일 ${dayTasks.length}개` : ''}${dayEvents ? `, 일정 ${dayEvents.length}개` : ''}${isToday ? ', 오늘' : ''}`;
    const box = (pressed: boolean) => (
      <View
        testID={`cal-box-${day}`}
        style={[
          styles.box,
          {
            borderColor: isToday ? colors.accentFill : 'transparent',
            backgroundColor: selected ? colors.accentSoft : pressed ? colors.chip : 'transparent',
          },
        ]}
      >
        <Text
          style={[
            styles.dayNumber,
            {
              fontFamily: fonts.chrome,
              color: selected ? colors.onAccentSoft : isToday ? colors.accentText : colors.fg,
            },
          ]}
        >
          {String(day)}
        </Text>
        {has && (
          <View testID="cal-dots" style={styles.dots}>
            {dayTasks && <View testID="cal-dot-task" style={[styles.dot, { backgroundColor: colors.accentFill }]} />}
            {dayEvents && <View testID="cal-dot-gcal" style={[styles.dot, { backgroundColor: colors.gcal }]} />}
          </View>
        )}
      </View>
    );

    if (!has) {
      // 누를 수 없다. TalkBack은 "사용 중지됨"으로 읽는다(안드로이드는 accessible이 포커스 가능을 켜서 키보드 포커스만 따로 끌 수 없다)
      return (
        <View
          key={day}
          testID={`cal-day-${day}`}
          accessible
          accessibilityLabel={label}
          accessibilityState={{ disabled: true }}
          style={styles.cell}
        >
          {box(false)}
        </View>
      );
    }
    return (
      <Pressable
        key={day}
        testID={`cal-day-${day}`}
        onPress={() => onSelectDay(day)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        style={styles.cell}
      >
        {({ pressed }) => box(pressed)}
      </Pressable>
    );
  };

  const renderImport = (event: CalendarEvent) => {
    const state = stateOf(event);
    const done = state === 'done';
    const busy = state === 'busy';
    const inactive = done || busy;
    const visible = done ? '태스크로 가져왔어요' : busy ? '가져오는 중…' : '+ 태스크로 가져오기';
    const spoken = done ? '태스크로 가져왔어요' : busy ? '가져오는 중' : '태스크로 가져오기';
    const color = inactive ? colors.sub : colors.accentText;
    return (
      <Pressable
        testID={`cal-import-${event.id}`}
        onPress={inactive ? undefined : () => importEvent(event)}
        disabled={inactive}
        accessibilityRole="button"
        accessibilityLabel={`${spoken} ${importTitle(event)}`}
        accessibilityState={{ disabled: inactive, busy }}
        style={styles.importButton}
      >
        {done && <PixelMark name="check" size={12} color={colors.sub} />}
        <Text style={[styles.importText, { fontFamily: fonts.displayBold, color }]}>{visible}</Text>
      </Pressable>
    );
  };

  const renderList = (day: number) => {
    const rows = [
      ...(tasksByDay.get(day) ?? []).map((task) => ({ kind: 'task' as const, task, key: `t-${task.taskId}` })),
      ...(eventsByDay.get(day) ?? []).map((event) => ({ kind: 'event' as const, event, key: `e-${event.id}` })),
    ];
    const weekday = WEEKDAYS[new Date(year, month, day).getDay()];
    return (
      <View testID="cal-day-list">
        <PixelDots style={styles.listDots} />
        <Text accessibilityRole="header" style={[styles.listHead, { fontFamily: fonts.displayBold, color: colors.fg }]}>
          {`${month + 1}월 ${day}일(${weekday})`}
        </Text>
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {index > 0 && <PixelDots />}
            <View testID={`cal-row-${row.key}`} style={styles.row}>
              <View
                style={[styles.rowDot, { backgroundColor: row.kind === 'task' ? colors.accentFill : colors.gcal }]}
              />
              <View style={styles.rowBody}>
                <Text numberOfLines={1} style={[styles.rowTitle, { fontFamily: fonts.bodyBold, color: colors.fg }]}>
                  {row.kind === 'task' ? row.task.title : importTitle(row.event)}
                </Text>
                <Text style={[styles.rowTime, { fontFamily: fonts.chrome, color: colors.sub }]}>
                  {row.kind === 'task' ? `마감 ${formatTime(row.task.deadline) ?? ''}` : eventTime(row.event)}
                </Text>
                {row.kind === 'event' && onImport && renderImport(row.event)}
              </View>
            </View>
          </Fragment>
        ))}
      </View>
    );
  };

  return (
    <View>
      <View testID="cal-head" style={styles.head}>
        <View testID="cal-band" style={[styles.band, { backgroundColor: colors.chip }]} />
        <Text
          accessibilityLabel={`${year}년 ${month + 1}월`}
          accessibilityLiveRegion="polite"
          style={[styles.monthLabel, { fontFamily: fonts.chrome, color: colors.fg }]}
        >
          {`${year}. ${month + 1}`}
        </Text>
        <View style={styles.nav}>
          {([['이전 달', '<', onPrevMonth], ['다음 달', '>', onNextMonth]] as const).map(([name, glyph, handler]) => (
            <Pressable
              key={name}
              onPress={handler}
              accessibilityRole="button"
              accessibilityLabel={name}
              style={styles.navButton}
            >
              {({ pressed }) => (
                <Text style={[styles.navGlyph, { fontFamily: fonts.chrome, color: pressed ? colors.accentText : colors.fg }]}>
                  {glyph}
                </Text>
              )}
            </Pressable>
          ))}
        </View>
      </View>

      <View testID="cal-grid" style={styles.grid}>
        <View testID="cal-weekdays" style={styles.weekdays}>
          {WEEKDAYS.map((name) => (
            <Text key={name} style={[styles.weekday, { fontFamily: fonts.display, color: colors.sub }]}>
              {name}
            </Text>
          ))}
        </View>
        {weeks.map((week, index) => (
          <View key={index} testID="cal-week" style={styles.week}>
            {week.map((day, col) => day === null ? (
              <View key={`blank-${col}`} testID="cal-blank" importantForAccessibility="no" style={styles.cell} />
            ) : renderDay(day))}
          </View>
        ))}
      </View>

      <View testID="cal-legend" style={styles.legend}>
        <View style={styles.legendItem}>
          <View testID="cal-legend-task" style={[styles.legendSquare, { backgroundColor: colors.accentFill }]} />
          <Text style={[styles.legendText, { fontFamily: fonts.body, color: colors.sub }]}>태스크</Text>
        </View>
        <View style={styles.legendItem}>
          <View testID="cal-legend-gcal" style={[styles.legendSquare, { backgroundColor: colors.gcal }]} />
          <Text style={[styles.legendText, { fontFamily: fonts.body, color: colors.sub }]}>구글 캘린더</Text>
        </View>
      </View>

      {shownDay !== null && renderList(shownDay)}
    </View>
  );
}

const styles = StyleSheet.create({
  // 48dp 줄이 터치 높이를 갖고 36dp chip 띠는 그 안에서 그림만 맡는다(F3). 띠 아래 6dp가 격자 위 여백이다.
  head: { height: HEAD, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 8 },
  band: { position: 'absolute', left: 0, right: 0, top: (HEAD - BAND) / 2, height: BAND },
  monthLabel: { fontSize: 14, lineHeight: 18 },
  nav: { flexDirection: 'row' },
  navButton: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  navGlyph: { fontSize: 14, lineHeight: 18 },
  grid: { marginHorizontal: -GRID_BLEED },
  weekdays: { flexDirection: 'row', marginBottom: 4 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, lineHeight: 17 },
  week: { flexDirection: 'row' },
  cell: { flex: 1, height: CELL, alignItems: 'center', justifyContent: 'center' },
  // 테두리는 모든 상자에 두고 색만 바꾼다 — 오늘만 안쪽이 2dp 줄어 숫자·점이 흔들리지 않게
  box: { width: BOX, height: BOX, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingBottom: 4 },
  dayNumber: { fontSize: 12, lineHeight: 14 },
  dots: { position: 'absolute', left: 0, right: 0, bottom: 2, flexDirection: 'row', justifyContent: 'center', gap: 2 },
  dot: { width: 4, height: 4 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendSquare: { width: 6, height: 6 },
  legendText: { fontSize: 12, lineHeight: 17 },
  listDots: { marginTop: 16 },
  listHead: { fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 0 },
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 8 },
  rowDot: { width: 6, height: 6, marginTop: 6 }, // spacing-ok: 줄 높이 19 안에서 점 6의 가운데 (19 − 6) / 2 = 6.5를 내림한 값,
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 13.5, lineHeight: 19 },
  rowTime: { fontSize: 12, lineHeight: 16 },
  importButton: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginBottom: -7 }, // spacing-ok: 터치 보정 음수 margin — 글자 아래 (48 − 18) / 2 − 7 = 8에 행 안쪽 8을 더해 16. 함정: 척도값 -8로 바꾸면 15가 된다
  importText: { fontSize: 12.5, lineHeight: 18 },
});
