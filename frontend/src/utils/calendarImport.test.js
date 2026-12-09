import { describe, expect, it } from 'vitest'
import { isEventImported } from './calendarImport'

const event = { id: 'g-1', summary: '주간 회의', start: '2026-12-16T10:00:00', end: '2026-12-16T11:00:00' }

describe('isEventImported', () => {
  it('ISO 문자열 일정과 배열 날짜 태스크가 같은 시각이면 가져온 것으로 본다', () => {
    const task = { taskId: 1, title: '주간 회의', startTime: [2026, 12, 16, 10, 0], endTime: [2026, 12, 16, 11, 0, 0] }
    expect(isEventImported(event, [task])).toBe(true)
  })

  it('배열 날짜 일정과 ISO 문자열 태스크도 같은 시각이면 일치한다', () => {
    const arrayEvent = { ...event, start: [2026, 12, 16, 10, 0], end: [2026, 12, 16, 11, 0] }
    const task = { taskId: 1, title: '주간 회의', startTime: '2026-12-16T10:00:00', endTime: '2026-12-16T11:00:00' }
    expect(isEventImported(arrayEvent, [task])).toBe(true)
  })

  it('제목만 같고 시각이 다르면 가져온 것이 아니다', () => {
    const task = { taskId: 1, title: '주간 회의', startTime: '2026-12-23T10:00:00', endTime: '2026-12-23T11:00:00' }
    expect(isEventImported(event, [task])).toBe(false)
  })

  it('시각이 같아도 제목이 다르면 가져온 것이 아니다', () => {
    const task = { taskId: 1, title: '월간 회의', startTime: event.start, endTime: event.end }
    expect(isEventImported(event, [task])).toBe(false)
  })

  it('일정에 end가 없고 태스크 endTime이 null이면 같음으로 본다', () => {
    const noEnd = { id: 'g-2', summary: '병원', start: '2026-12-17T09:30:00' }
    const task = { taskId: 2, title: '병원', startTime: '2026-12-17T09:30:00', endTime: null }
    expect(isEventImported(noEnd, [task])).toBe(true)
  })

  it('한쪽만 시각이 있으면 다르다', () => {
    const task = { taskId: 1, title: '주간 회의', startTime: event.start, endTime: null }
    expect(isEventImported(event, [task])).toBe(false)
  })

  it('태스크 목록이 비었거나 없으면 거짓', () => {
    expect(isEventImported(event, [])).toBe(false)
    expect(isEventImported(event, undefined)).toBe(false)
  })
})
