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

  it('live={false}면 live region이 아니다(부모가 늘 떠 있는 알림 영역으로 읽힌다)', () => {
    const { container } = render(<UndoToast message="완료" live={false} onUndo={vi.fn()} onClose={vi.fn()} />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(container.querySelector('.undo-toast')).toHaveTextContent('완료')
    expect(screen.getByRole('button', { name: '되돌리기' })).toBeInTheDocument()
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

  it('포커스가 알림 안에 있는 동안 멈추고, 밖으로 나가면 처음부터 다시 센다', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    render(
      <>
        <button type="button">밖</button>
        <UndoToast message="완료" onUndo={vi.fn()} onClose={onClose} />
      </>,
    )
    act(() => { vi.advanceTimersByTime(3000) })
    act(() => { screen.getByRole('button', { name: '되돌리기' }).focus() })
    act(() => { vi.advanceTimersByTime(10000) })
    expect(onClose).not.toHaveBeenCalled()

    act(() => { screen.getByRole('button', { name: '밖' }).focus() })
    act(() => { vi.advanceTimersByTime(3999) })
    expect(onClose).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('마우스가 올라가 있는 동안 멈추고, 벗어나면 다시 센다', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    render(<UndoToast message="완료" onUndo={vi.fn()} onClose={onClose} />)
    const toast = screen.getByRole('status')
    act(() => { vi.advanceTimersByTime(3000) })
    fireEvent.mouseEnter(toast)
    act(() => { vi.advanceTimersByTime(10000) })
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.mouseLeave(toast)
    act(() => { vi.advanceTimersByTime(3999) })
    expect(onClose).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('포커스와 hover가 겹치면 둘 다 풀려야 다시 센다', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    render(<UndoToast message="완료" onUndo={vi.fn()} onClose={onClose} />)
    const toast = screen.getByRole('status')
    const undo = screen.getByRole('button', { name: '되돌리기' })
    act(() => { undo.focus() })
    fireEvent.mouseEnter(toast)
    fireEvent.mouseLeave(toast)
    act(() => { vi.advanceTimersByTime(10000) })
    expect(onClose).not.toHaveBeenCalled()
    act(() => { undo.blur() })
    act(() => { vi.advanceTimersByTime(4000) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('message가 바뀌면 타이머를 처음부터 다시 센다', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    const { rerender } = render(<UndoToast message={'"가" 완료'} onUndo={vi.fn()} onClose={onClose} />)
    act(() => { vi.advanceTimersByTime(3000) })
    rerender(<UndoToast message={'"나" 완료'} onUndo={vi.fn()} onClose={onClose} />)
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
