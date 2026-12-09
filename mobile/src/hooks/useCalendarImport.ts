import { useEffect, useRef, useState } from 'react';
import { announce } from '../a11y/announce';
import type { CalendarEvent } from '../api/calendar';
import { getApiErrorMessage } from '../api/client';
import { createTask } from '../api/tasks';
import type { TaskResponse } from '../api/types';
import type { ImportState } from '../components/calendar/CalendarView';
import { useToast } from '../components/retro/ToastProvider';
import { importTitle, isEventImported } from '../tasks/calendarImport';
import { parseDate } from '../tasks/dates';

type Options = {
  tasks: TaskResponse[];
  /** 부모의 목록 다시 불러오기. 성공했으면 true */
  onTaskAdded(): Promise<boolean>;
  /** 부모가 목록을 다시 불러오는 데 성공할 때마다 바뀌는 값 */
  syncKey: number;
};

// 응답 없음·5xx(504 포함)는 서버가 이미 저장했을 수 있다 — 바로 풀면 다시 눌러 중복 생성·AI 사용량 이중 차감이 된다
function isAmbiguousFailure(error: unknown): boolean {
  const response = (error as { response?: { status?: number } } | null)?.response;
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

/**
 * 구글 일정 → 태스크 가져오기와 중복 방지(웹 MiniCalendar.jsx 이식).
 * 바텀시트는 닫힐 때 내용을 언마운트한다 — 이 훅은 시트 바깥(항상 마운트된 쪽)에서 불러야 닫았다 열어도 잠금이 남는다.
 */
export function useCalendarImport({ tasks, onTaskAdded, syncKey }: Options) {
  const toast = useToast();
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

  const onImport = async (event: CalendarEvent) => {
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

  return { importStateOf, onImport };
}
