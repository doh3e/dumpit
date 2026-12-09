import type { CalendarEvent } from '../../api/calendar';
import type { TaskResponse } from '../../api/types';
import { importTitle, isEventImported } from '../calendarImport';

const event: CalendarEvent = { id: 'g-1', summary: '주간 회의', start: '2026-12-16T10:00:00', end: '2026-12-16T11:00:00' };
const task = (o: Record<string, unknown>) => ({ taskId: '1', title: '주간 회의', startTime: null, endTime: null, ...o }) as unknown as TaskResponse;

describe('isEventImported', () => {
  it('ISO 일정과 배열 날짜 태스크가 같은 시각이면 가져온 것', () => {
    expect(isEventImported(event, [task({ startTime: [2026, 12, 16, 10, 0], endTime: [2026, 12, 16, 11, 0, 0] })])).toBe(true);
  });
  it('배열 날짜 일정과 ISO 태스크도 일치', () => {
    const arrayEvent = { ...event, start: [2026, 12, 16, 10, 0], end: [2026, 12, 16, 11, 0] } as unknown as CalendarEvent;
    expect(isEventImported(arrayEvent, [task({ startTime: '2026-12-16T10:00:00', endTime: '2026-12-16T11:00:00' })])).toBe(true);
  });
  it('제목만 같고 시각이 다르면 거짓', () => {
    expect(isEventImported(event, [task({ startTime: '2026-12-23T10:00:00', endTime: '2026-12-23T11:00:00' })])).toBe(false);
  });
  it('시각이 같아도 제목이 다르면 거짓', () => {
    expect(isEventImported(event, [task({ title: '월간 회의', startTime: event.start, endTime: event.end })])).toBe(false);
  });
  it('end 없음 + endTime null은 같음', () => {
    const noEnd: CalendarEvent = { id: 'g-2', summary: '병원', start: '2026-12-17T09:30:00', end: null };
    expect(isEventImported(noEnd, [task({ title: '병원', startTime: '2026-12-17T09:30:00', endTime: null })])).toBe(true);
  });
  it('한쪽만 시각이 있으면 다르다', () => {
    expect(isEventImported(event, [task({ startTime: event.start, endTime: null })])).toBe(false);
  });
  it('목록이 비었거나 없으면 거짓', () => {
    expect(isEventImported(event, [])).toBe(false);
    expect(isEventImported(event, undefined)).toBe(false);
    expect(isEventImported(event, null)).toBe(false);
  });
  it('summary null은 가져오기 제목 (제목 없음)과 같다', () => {
    const untitled: CalendarEvent = { id: 'g-3', summary: null, start: event.start, end: event.end };
    expect(importTitle(untitled)).toBe('(제목 없음)');
    expect(isEventImported(untitled, [task({ title: '(제목 없음)', startTime: event.start, endTime: event.end })])).toBe(true);
  });
});
