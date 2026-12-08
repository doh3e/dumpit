// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import useDevicePixelRatio, { getDevicePixelRatio } from './useDevicePixelRatio'

function Probe({ id = 'dpr' }) {
  return <span data-testid={id}>{useDevicePixelRatio()}</span>
}

const resizeCalls = (spy) => spy.mock.calls.filter(([type]) => type === 'resize')

function stubMatchMedia() {
  const queries = []
  window.matchMedia = vi.fn((media) => {
    const listeners = new Set()
    const mql = {
      media,
      addEventListener: vi.fn((type, fn) => type === 'change' && listeners.add(fn)),
      removeEventListener: vi.fn((type, fn) => type === 'change' && listeners.delete(fn)),
      fire: () => listeners.forEach((fn) => fn({ matches: false, media })),
      listenerCount: () => listeners.size,
    }
    queries.push(mql)
    return mql
  })
  return queries
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.devicePixelRatio = 1
  delete window.matchMedia
})

describe('getDevicePixelRatio', () => {
  it('window.devicePixelRatio를 돌려주고 없으면 1이다', () => {
    window.devicePixelRatio = 1.25
    expect(getDevicePixelRatio()).toBe(1.25)
    window.devicePixelRatio = 0
    expect(getDevicePixelRatio()).toBe(1)
  })
})

describe('useDevicePixelRatio', () => {
  it('현재 기기 배율을 읽는다', () => {
    window.devicePixelRatio = 2
    const { getByTestId } = render(<Probe />)
    expect(getByTestId('dpr').textContent).toBe('2')
  })

  it('배율이 바뀐 뒤 resize가 오면 새 값으로 다시 그린다', () => {
    window.devicePixelRatio = 2
    const { getByTestId } = render(<Probe />)
    act(() => {
      window.devicePixelRatio = 1.5
      window.dispatchEvent(new Event('resize'))
    })
    expect(getByTestId('dpr').textContent).toBe('1.5')
  })

  it('여러 개를 그려도 resize 구독은 하나이고 언마운트하면 모두 뗀다', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = render(
      <>
        <Probe id="a" />
        <Probe id="b" />
        <Probe id="c" />
      </>,
    )
    expect(resizeCalls(add)).toHaveLength(1)
    unmount()
    expect(resizeCalls(remove)).toHaveLength(1)
    expect(resizeCalls(remove)[0][1]).toBe(resizeCalls(add)[0][1])
  })

  it('해상도 쿼리 change에서 다시 읽고 쿼리를 새 배율로 다시 건다', () => {
    const queries = stubMatchMedia()
    window.devicePixelRatio = 2
    const { getByTestId, unmount } = render(<Probe />)
    expect(queries.map((q) => q.media)).toEqual(['(resolution: 2dppx)'])

    act(() => {
      window.devicePixelRatio = 1.5
      queries[0].fire()
    })
    expect(getByTestId('dpr').textContent).toBe('1.5')
    expect(queries.map((q) => q.media)).toEqual(['(resolution: 2dppx)', '(resolution: 1.5dppx)'])
    expect(queries[0].listenerCount()).toBe(0)
    expect(queries[1].listenerCount()).toBe(1)

    unmount()
    expect(queries[1].listenerCount()).toBe(0)
  })
})
