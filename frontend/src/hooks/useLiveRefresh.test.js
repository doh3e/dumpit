/* @vitest-environment jsdom */

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useLiveRefresh, { createMutationGuard } from './useLiveRefresh'

function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

const advance = (ms) => act(() => { vi.advanceTimersByTime(ms) })

describe('useLiveRefresh', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setVisibility('visible')
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('창 focus에서 다시 부른다', () => {
    const refetch = vi.fn()
    renderHook(() => useLiveRefresh(refetch))
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('visible이 되면 부르고 hidden이 되면 부르지 않는다', () => {
    const refetch = vi.fn()
    renderHook(() => useLiveRefresh(refetch))
    setVisibility('hidden')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(refetch).not.toHaveBeenCalled()
    setVisibility('visible')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('60초 주기로 부르되 숨겨져 있으면 건너뛴다', () => {
    const refetch = vi.fn()
    renderHook(() => useLiveRefresh(refetch))
    advance(60_000)
    expect(refetch).toHaveBeenCalledTimes(1)
    setVisibility('hidden')
    advance(120_000)
    expect(refetch).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    advance(60_000)
    expect(refetch).toHaveBeenCalledTimes(2)
  })

  it('5초 안에 연달아 온 신호는 한 번으로 묶고 간격이 지나면 다시 부른다', () => {
    const refetch = vi.fn()
    renderHook(() => useLiveRefresh(refetch))
    act(() => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(refetch).toHaveBeenCalledTimes(1)
    advance(4_999)
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(refetch).toHaveBeenCalledTimes(1)
    advance(1)
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(refetch).toHaveBeenCalledTimes(2)
  })

  it('intervalMs와 minGapMs를 바꿀 수 있다', () => {
    const refetch = vi.fn()
    renderHook(() => useLiveRefresh(refetch, { intervalMs: 1_000, minGapMs: 0 }))
    advance(3_000)
    expect(refetch).toHaveBeenCalledTimes(3)
  })

  it('enabled가 false이면 부르지 않는다', () => {
    const refetch = vi.fn()
    renderHook(() => useLiveRefresh(refetch, { enabled: false }))
    act(() => { window.dispatchEvent(new Event('focus')) })
    advance(120_000)
    expect(refetch).not.toHaveBeenCalled()
  })

  it('마운트된 채 enabled가 true에서 false로 바뀌면 더 이상 부르지 않는다', () => {
    const refetch = vi.fn()
    const { rerender } = renderHook(({ on }) => useLiveRefresh(refetch, { enabled: on }), { initialProps: { on: true } })
    rerender({ on: false })
    act(() => { window.dispatchEvent(new Event('focus')) })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    advance(120_000)
    expect(refetch).not.toHaveBeenCalled()
  })

  it('비동기 refetch가 거부돼도 처리되지 않은 rejection을 만들지 않는다', async () => {
    const rejection = Promise.reject(new Error('boom'))
    const catchSpy = vi.spyOn(rejection, 'catch')
    const refetch = vi.fn(() => rejection)
    renderHook(() => useLiveRefresh(refetch))
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(catchSpy).toHaveBeenCalledTimes(1)
    await expect(rejection.then(() => 'ok', () => 'handled')).resolves.toBe('handled')
  })

  it('언마운트 뒤에는 부르지 않는다', () => {
    const refetch = vi.fn()
    const { unmount } = renderHook(() => useLiveRefresh(refetch))
    unmount()
    act(() => { window.dispatchEvent(new Event('focus')) })
    advance(120_000)
    expect(refetch).not.toHaveBeenCalled()
  })

  it('리렌더로 바뀐 최신 refetch를 부른다', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(({ fn }) => useLiveRefresh(fn), { initialProps: { fn: first } })
    rerender({ fn: second })
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})

describe('createMutationGuard', () => {
  it('시작 뒤 mutation이 있으면 stale이다', () => {
    const guard = createMutationGuard()
    const token = guard.begin()
    expect(guard.isStale(token)).toBe(false)
    guard.bump()
    expect(guard.isStale(token)).toBe(true)
  })

  it('mutation 뒤에 시작한 갱신은 stale이 아니다', () => {
    const guard = createMutationGuard()
    guard.bump()
    expect(guard.isStale(guard.begin())).toBe(false)
  })
})
