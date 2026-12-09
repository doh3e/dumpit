import type { CalendarEvent } from '../api/calendar';
import type { TaskResponse } from '../api/types';
import { parseDate } from './dates';

// 백엔드가 externalEventId를 안 내줘서 제목·시각 일치로 판정한다. 오래전에 끝낸 일·제목이나 시각을 바꾼 태스크는 다시 가져올 수 있다.

/** 가져오기 POST가 보내는 제목과 같아야 한다(MiniCalendar importEvent) */
export function importTitle(event: CalendarEvent): string {
  return event.summary ?? '(제목 없음)';
}

function sameInstant(a: string | number[] | null | undefined, b: string | number[] | null | undefined): boolean {
  const left = parseDate(a);
  const right = parseDate(b);
  if (!left || !right) return !left && !right;
  return left.getTime() === right.getTime();
}

export function isEventImported(event: CalendarEvent, tasks: TaskResponse[] | null | undefined): boolean {
  if (!event || !Array.isArray(tasks)) return false;
  const title = importTitle(event);
  return tasks.some((task) => task?.title === title
    && sameInstant(task.startTime, event.start)
    && sameInstant(task.endTime, event.end));
}
