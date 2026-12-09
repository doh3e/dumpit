// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import useReducedMotion from './useReducedMotion'

function Probe() {
  return <span data-testid="reduced">{String(useReducedMotion())}</span>
}

function stubMatchMedia(matches) {
  const listeners = new Set()
  const mql = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn((type, fn) => type === 'change' && listeners.add(fn)),
    removeEventListener: vi.fn((type, fn) => type === 'change' && listeners.delete(fn)),
    fire: (next) => listeners.forEach((fn) => fn({ matches: next })),
    listenerCount: () => listeners.size,
  }
  window.matchMedia = vi.fn(() => mql)
  return mql
}

afterEach(() => {
  cleanup()
  delete window.matchMedia
})

describe('useReducedMotion', () => {
  it('matchMedia가 없으면(jsdom) 줄이지 않은 것으로 본다', () => {
    expect(window.matchMedia).toBeUndefined()
    render(<Probe />)
    expect(screen.getByTestId('reduced').textContent).toBe('false')
  })

  it('OS 설정을 읽고 바뀌면 따라간다', () => {
    const mql = stubMatchMedia(true)
    const { unmount } = render(<Probe />)
    expect(screen.getByTestId('reduced').textContent).toBe('true')
    act(() => mql.fire(false))
    expect(screen.getByTestId('reduced').textContent).toBe('false')
    unmount()
    expect(mql.listenerCount()).toBe(0)
  })
})
