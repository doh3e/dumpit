import { describe, expect, it } from 'vitest'
import { formatDueLabel } from './dates'

describe('formatDueLabel', () => {
  const now = new Date(2026, 8, 13, 10, 0)

  it('마감이 없거나 읽을 수 없으면 언젠가다', () => {
    expect(formatDueLabel(null, now)).toBe('언젠가')
    expect(formatDueLabel(undefined, now)).toBe('언젠가')
    expect(formatDueLabel('날짜 아님', now)).toBe('언젠가')
  })

  it('같은 날은 오늘 HH:MM이다', () => {
    expect(formatDueLabel('2026-09-13T18:00:00', now)).toBe('오늘 18:00')
    expect(formatDueLabel('2026-09-13T08:05:00', now)).toBe('오늘 08:05')
  })

  it('다음 날은 내일 HH:MM이다', () => {
    expect(formatDueLabel('2026-09-14T09:30:00', now)).toBe('내일 09:30')
  })

  it('월말·연말을 넘겨도 다음 날이면 내일이다', () => {
    const newYearsEve = new Date(2026, 11, 31, 22, 0)
    expect(formatDueLabel('2027-01-01T00:30:00', newYearsEve)).toBe('내일 00:30')
    expect(formatDueLabel('2026-10-01T12:00:00', new Date(2026, 8, 30, 9, 0))).toBe('내일 12:00')
  })

  it('그 밖의 날은 M/D(요일) HH:MM이다', () => {
    expect(formatDueLabel('2026-09-16T12:00:00', now)).toBe('9/16(수) 12:00')
    expect(formatDueLabel('2026-09-12T09:00:00', now)).toBe('9/12(토) 09:00')
    expect(formatDueLabel('2027-01-01T07:00:00', now)).toBe('1/1(금) 07:00')
  })

  it('백엔드 배열 날짜도 읽는다', () => {
    expect(formatDueLabel([2026, 9, 13, 21, 0], now)).toBe('오늘 21:00')
    expect(formatDueLabel([2026, 9, 20, 7, 5, 0], now)).toBe('9/20(일) 07:05')
  })
})
