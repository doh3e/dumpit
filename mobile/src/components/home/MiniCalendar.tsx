import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { announce } from '../../a11y/announce';
import { fetchCalendarEvents, type CalendarEvent } from '../../api/calendar';
import { API_BASE_URL, getApiErrorMessage } from '../../api/client';
import { createTask } from '../../api/tasks';
import type { TaskResponse } from '../../api/types';
import { useMinuteClock } from '../../hooks/useMinuteClock';
import { keys } from '../../query/keys';
import { importTitle, isEventImported } from '../../tasks/calendarImport';
import { parseDate } from '../../tasks/dates';
import { useTheme } from '../../theme/useTheme';
import { CalendarView, type ImportState } from '../calendar/CalendarView';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import { useToast } from '../retro/ToastProvider';

const CALENDAR_PERMISSION_CODES = [
  'CALENDAR_PERMISSION_REQUIRED',
  'GOOGLE_CALENDAR_RECONNECT_REQUIRED',
] as const;

/**
 * 웹의 MiniCalendar.jsx(frontend/src/components/MiniCalendar.jsx:83)와 동일한 URL 조합.
 * API_BASE_URL이 이미 서버 context-path(`/api`, backend/application.yml)를 포함하고,
 * SecurityConfig의 oauth2 authorization 엔드포인트도 그 context-path 아래에 등록되므로
 * `/api`를 떼어낼 필요 없이 그대로 이어 붙이면 된다.
 */
const GOOGLE_CALENDAR_CONNECT_URL = `${API_BASE_URL}/oauth2/authorization/google?calendar_consent=1`;

type AxiosLikeError = {
  isAxiosError?: boolean;
  response?: { status?: number; data?: { code?: unknown } };
};

function isCalendarPermissionError(error: unknown): boolean {
  if (
    typeof error !== 'object'
    || error === null
    || (error as AxiosLikeError).isAxiosError !== true
  ) {
    return false;
  }

  const code = (error as AxiosLikeError).response?.data?.code;
  return CALENDAR_PERMISSION_CODES.some((permissionCode) => permissionCode === code);
}

// 응답 없음·5xx(504 포함)는 서버가 이미 저장했을 수 있다 — 바로 풀면 다시 눌러 중복 생성·AI 사용량 이중 차감이 된다
function isAmbiguousFailure(error: unknown): boolean {
  const response = (error as AxiosLikeError | null)?.response;
  return !response || (response.status ?? 0) >= 500;
}

function getEstimatedMinutes(start: string | null, end: string | null): number | null {
  const startDate = parseDate(start);
  const endDate = parseDate(end);
  if (!startDate || !endDate) return null;

  const diffMinutes = (endDate.getTime() - startDate.getTime()) / 60_000;
  return diffMinutes > 0 && diffMinutes < 1440 ? Math.round(diffMinutes) : null;
}

const withId = (set: ReadonlySet<string>, id: string) => new Set(set).add(id);
function withoutId(set: ReadonlySet<string>, id: string) {
  const next = new Set(set);
  next.delete(id);
  return next;
}

type Props = {
  tasks: TaskResponse[];
  /** 부모의 목록 다시 불러오기. 성공했으면 true */
  onTaskAdded(): Promise<boolean>;
  /** 부모가 목록을 다시 불러오는 데 성공할 때마다 바뀌는 값 */
  syncKey: number;
};

export function MiniCalendar({ tasks, onTaskAdded, syncKey }: Props) {
  const { colors, fonts } = useTheme();
  const toast = useToast();
  const now = useMinuteClock();
  const [{ year, month }, setVisibleMonth] = useState(() => ({ year: now.getFullYear(), month: now.getMonth() }));
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [addingIds, setAddingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [importedIds, setImportedIds] = useState<ReadonlySet<string>>(() => new Set());
  // 애매한 실패 뒤 다시 불러오기도 실패한 일정 → 그때의 syncKey. 서버 저장 여부를 모르니 syncKey가 바뀔 때까지 잠가 둔다
  const [recheckAt, setRecheckAt] = useState<ReadonlyMap<string, number>>(() => new Map());
  // 같은 틱 연타는 다시 그리기(disabled) 전에 들어온다 — 진행 중·가져온 일정 id를 동기로 막는다
  const lockedIds = useRef(new Set<string>());
  const syncKeyRef = useRef(syncKey);
  useEffect(() => {
    syncKeyRef.current = syncKey;
  }, [syncKey]);

  const firstDayOfMonthDate = useMemo(() => new Date(year, month, 1), [year, month]);
  const lastDayOfMonthDate = useMemo(
    () => new Date(year, month + 1, 0, 23, 59, 59, 999),
    [year, month],
  );
  const calendarQuery = useQuery({
    queryKey: keys.calendar(year, month),
    queryFn: () => fetchCalendarEvents(firstDayOfMonthDate, lastDayOfMonthDate),
    retry: false,
  });
  const events = useMemo(
    () => (calendarQuery.isError ? [] : (calendarQuery.data ?? [])),
    [calendarQuery.data, calendarQuery.isError],
  );
  const showCalendarHint =
    calendarQuery.isError && isCalendarPermissionError(calendarQuery.error);

  const connectGoogleCalendar = () => {
    Linking.openURL(GOOGLE_CALENDAR_CONNECT_URL).catch(() => {
      toast.error('브라우저를 열지 못했어요. 잠시 후 다시 시도해주세요.');
    });
  };

  const moveMonth = (offset: number) => {
    setSelectedDay(null);
    setVisibleMonth((current) => {
      const next = new Date(current.year, current.month + offset, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const selectDay = (day: number) => {
    setSelectedDay((current) => (current === day ? null : day));
  };

  const importStateOf = (event: CalendarEvent): ImportState => {
    if (isEventImported(event, tasks) || importedIds.has(event.id)) return 'done';
    return addingIds.has(event.id) || recheckAt.get(event.id) === syncKey ? 'busy' : 'idle';
  };

  const refreshTasks = async (): Promise<boolean> => {
    try {
      return (await onTaskAdded()) === true;
    } catch {
      return false;
    }
  };

  const importEvent = async (event: CalendarEvent) => {
    if (lockedIds.current.has(event.id) || importStateOf(event) !== 'idle') return;
    lockedIds.current.add(event.id);
    setAddingIds((prev) => withId(prev, event.id));
    let imported = false;
    let awaitingRecheck = false;
    try {
      await createTask({
        title: importTitle(event),   // 제목 없는 이벤트도 서버 @NotBlank에 안 걸리게
        description: event.memo ?? '(구글 캘린더에서 가져옴)',
        deadline: event.end ?? event.start ?? null,
        startTime: event.start ?? null,
        endTime: event.end ?? null,
        estimatedMinutes: getEstimatedMinutes(event.start, event.end),
        isLocked: true,
      });
      imported = true;
      setImportedIds((prev) => withId(prev, event.id));
      // toast.show도 발화한다 — 제목이 담긴 발화를 뒤에 둬서 끊기더라도 이것이 남게 한다
      toast.show('태스크로 가져왔어요');
      announce(`"${importTitle(event)}" 태스크로 가져왔어요`);
      void refreshTasks();
    } catch (error) {
      // 모바일은 API 계층이 토스트를 띄우지 않는다(웹 isErrorToasted에 해당하는 경로 없음) — 여기 한 번만
      toast.error(getApiErrorMessage(error, '태스크 추가에 실패했어요'));
      if (isAmbiguousFailure(error) && !(await refreshTasks())) awaitingRecheck = true;
    } finally {
      if (!imported) lockedIds.current.delete(event.id);
      setAddingIds((prev) => withoutId(prev, event.id));
      if (awaitingRecheck) setRecheckAt((prev) => new Map(prev).set(event.id, syncKeyRef.current));
    }
  };

  return (
    <View>
      <CalendarView
        year={year}
        month={month}
        today={now}
        tasks={tasks}
        events={events}
        selectedDay={selectedDay}
        onSelectDay={selectDay}
        onPrevMonth={() => moveMonth(-1)}
        onNextMonth={() => moveMonth(1)}
        importStateOf={importStateOf}
        onImport={importEvent}
      />

      {showCalendarHint && (
        <View testID="cal-permission">
          <PixelDots style={styles.hintDots} />
          <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
            구글 캘린더를 연결하면 일정이 여기 보여요
          </Text>
          <PixelButton label="구글 캘린더 연결하기" onPress={connectGoogleCalendar} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hintDots: { marginTop: 12 },
  hint: { fontSize: 12, lineHeight: 17, marginTop: 10, marginBottom: 4 },
});
