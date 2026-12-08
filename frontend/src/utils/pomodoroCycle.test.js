import { describe, it, expect } from 'vitest'
import { nextAfterFocus, autoStartNextFocus, pomodoroModeLabel } from './pomodoroCycle'

describe('nextAfterFocus', () => {
  it('세트 1(기존 동작)은 항상 짧은 휴식 - DONE 없음', () => {
    expect(nextAfterFocus({ completedSets: 1, setsTarget: 1, longBreakEvery: 4 }))
      .toEqual({ type: 'BREAK', long: false })
  })

  it('유한 세트 마지막 집중 후에는 휴식 없이 종료', () => {
    expect(nextAfterFocus({ completedSets: 4, setsTarget: 4, longBreakEvery: 4 }))
      .toEqual({ type: 'DONE' })
    expect(nextAfterFocus({ completedSets: 2, setsTarget: 2, longBreakEvery: 4 }))
      .toEqual({ type: 'DONE' })
  })

  it('중간 세트는 짧은 휴식', () => {
    expect(nextAfterFocus({ completedSets: 1, setsTarget: 4, longBreakEvery: 4 }))
      .toEqual({ type: 'BREAK', long: false })
    expect(nextAfterFocus({ completedSets: 3, setsTarget: 4, longBreakEvery: 4 }))
      .toEqual({ type: 'BREAK', long: false })
  })

  it('긴 휴식 주기에 해당하면 긴 휴식', () => {
    expect(nextAfterFocus({ completedSets: 4, setsTarget: 6, longBreakEvery: 4 }))
      .toEqual({ type: 'BREAK', long: true })
    expect(nextAfterFocus({ completedSets: 8, setsTarget: 0, longBreakEvery: 4 }))
      .toEqual({ type: 'BREAK', long: true })
  })

  it('무한(0)은 DONE 없이 계속', () => {
    expect(nextAfterFocus({ completedSets: 99, setsTarget: 0, longBreakEvery: 4 }).type)
      .toBe('BREAK')
  })
})

describe('autoStartNextFocus', () => {
  it('세트 1만 수동(기존 동작), 나머지는 자동 계속', () => {
    expect(autoStartNextFocus(1)).toBe(false)
    expect(autoStartNextFocus(2)).toBe(true)
    expect(autoStartNextFocus(0)).toBe(true)
  })
})

describe('pomodoroModeLabel', () => {
  const idle = { running: false, mode: 'FOCUS', remaining: 1500, total: 1500, currentSet: 0, setsTarget: 4 }

  it('대기는 FOCUS와 이번 세트 번호', () => {
    expect(pomodoroModeLabel(idle)).toBe('FOCUS 1/4')
  })

  it('진행 중 휴식은 방금 끝낸 세트 번호', () => {
    expect(pomodoroModeLabel({ ...idle, running: true, mode: 'BREAK', remaining: 200, total: 300, currentSet: 1 }))
      .toBe('BREAK 1/4')
  })

  it('멈췄는데 남은 시간이 전체보다 적으면 PAUSE', () => {
    expect(pomodoroModeLabel({ ...idle, remaining: 1499 })).toBe('PAUSE')
    expect(pomodoroModeLabel({ ...idle, mode: 'BREAK', remaining: 10, total: 300, currentSet: 1 })).toBe('PAUSE')
  })

  it('무한 세트(0)는 번호만', () => {
    expect(pomodoroModeLabel({ ...idle, running: true, remaining: 1000, currentSet: 2, setsTarget: 0 }))
      .toBe('FOCUS 3')
  })

  it('세트 1은 FOCUS 1/1', () => {
    expect(pomodoroModeLabel({ ...idle, setsTarget: 1 })).toBe('FOCUS 1/1')
  })

  it('번호는 목표 세트를 넘지 않는다', () => {
    expect(pomodoroModeLabel({ ...idle, running: true, remaining: 10, currentSet: 4, setsTarget: 4 }))
      .toBe('FOCUS 4/4')
  })
})
