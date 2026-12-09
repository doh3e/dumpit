// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import UndoToast from './UndoToast'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('UndoToast', () => {
  it('상태 알림으로 문구와 되돌리기 버튼을 보인다', () => {
    render(<UndoToast message={'"빨래 널기" 완료'} onUndo={vi.fn()} onClose={vi.fn()} />)
    const toast = screen.getByRole('status')
    expect(toast).toHaveClass('undo-toast', 'font-galmuri')
    expect(toast).toHaveTextContent('"빨래 널기" 완료')
    expect(screen.getByRole('button', { name: '되돌리기' })).toHaveClass('px-hit')
  })

  it('되돌리기를 누르면 onUndo와 onClose를 부르고 타이머는 다시 닫지 않는다', () => {
    vi.useFakeTimers()
    const onUndo = vi.fn()
    const onClose = vi.fn()
    render(<UndoToast message="완료" onUndo={onUndo} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    act(() => { vi.advanceTimersByTime(5000) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('4초 뒤 onClose를 부른다', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    render(<UndoToast message="완료" onUndo={vi.fn()} onClose={onClose} />)
    act(() => { vi.advanceTimersByTime(3999) })
    expect(onClose).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('부모가 다시 그려도(새 콜백) 타이머를 처음부터 다시 세지 않는다', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    const { rerender } = render(<UndoToast message="완료" onUndo={vi.fn()} onClose={() => onClose('a')} duration={1000} />)
    act(() => { vi.advanceTimersByTime(600) })
    rerender(<UndoToast message="완료" onUndo={vi.fn()} onClose={() => onClose('b')} duration={1000} />)
    act(() => { vi.advanceTimersByTime(400) })
    expect(onClose).toHaveBeenCalledExactlyOnceWith('b')
  })
})
