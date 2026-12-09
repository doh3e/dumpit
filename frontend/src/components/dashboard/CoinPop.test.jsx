// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CoinPop from './CoinPop'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const pop = () => document.body.querySelector('.coin-pop')

describe('CoinPop', () => {
  it('+38은 대표색, 코인 아이콘 24, 좌표에 고정, 보조기기에서 숨긴다', () => {
    render(<CoinPop x={120} y={340} amount={38} onDone={vi.fn()} />)
    const el = pop()
    expect(el).toHaveTextContent('+38')
    expect(el).toHaveClass('font-dungeon', 'text-primary')
    expect(el).not.toHaveClass('text-danger')
    expect(el).toHaveAttribute('aria-hidden', 'true')
    expect(el.style.left).toBe('120px')
    expect(el.style.top).toBe('340px')
    const icon = el.querySelector('svg')
    expect(icon).toHaveAttribute('width', '24')
  })

  it('음수는 ASCII "-"와 위험색(서브셋에 없는 U+2212를 쓰지 않는다)', () => {
    render(<CoinPop x={0} y={0} amount={-38} onDone={vi.fn()} />)
    const el = pop()
    expect(el.textContent).toBe('-38')
    expect(el.textContent).not.toContain('−')
    expect(el).toHaveClass('text-danger')
    expect(el).not.toHaveClass('text-primary')
  })

  it('1.1초 뒤 onDone을 한 번 부른다', () => {
    vi.useFakeTimers()
    const onDone = vi.fn()
    const { rerender } = render(<CoinPop x={0} y={0} amount={5} onDone={onDone} />)
    act(() => { vi.advanceTimersByTime(600) })
    rerender(<CoinPop x={0} y={0} amount={5} onDone={() => onDone()} />)
    act(() => { vi.advanceTimersByTime(499) })
    expect(onDone).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('1.1초 전에 사라지면 onDone을 부르지 않는다', () => {
    vi.useFakeTimers()
    const onDone = vi.fn()
    const { unmount } = render(<CoinPop x={0} y={0} amount={5} onDone={onDone} />)
    act(() => { vi.advanceTimersByTime(500) })
    unmount()
    act(() => { vi.advanceTimersByTime(2000) })
    expect(onDone).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
