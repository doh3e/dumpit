import { useMemo, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchCalendarEvents, type CalendarEvent } from '../../api/calendar';
import { API_BASE_URL } from '../../api/client';
import type { TaskResponse } from '../../api/types';
import { useMinuteClock } from '../../hooks/useMinuteClock';
import { keys } from '../../query/keys';
import { useTheme } from '../../theme/useTheme';
import { CalendarView, type ImportState } from '../calendar/CalendarView';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import { useToast } from '../common/ToastProvider';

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
  response?: { data?: { code?: unknown } };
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

type Props = {
  tasks: TaskResponse[];
  /** useCalendarImport가 준다 — 가져오기 상태는 시트가 닫혀도 남아야 해서 이 컴포넌트 밖에 둔다 */
  importStateOf(event: CalendarEvent): ImportState;
  onImport(event: CalendarEvent): void;
};

export function MiniCalendar({ tasks, importStateOf, onImport }: Props) {
  const { colors, fonts } = useTheme();
  const toast = useToast();
  const now = useMinuteClock();
  const [{ year, month }, setVisibleMonth] = useState(() => ({ year: now.getFullYear(), month: now.getMonth() }));
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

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
        onImport={onImport}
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
  hintDots: { marginTop: 16 },
  hint: { fontSize: 12, lineHeight: 17, marginTop: 8, marginBottom: 6 }, // spacing-ok: 6 + 연결 버튼 안쪽 2 = 보이는 8
});
