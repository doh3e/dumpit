// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NowHeroCard from './NowHeroCard'

const TASK = { taskId: 1, title: '발표 자료 초안 정리하기', description: '핵심 메시지부터\n둘째 줄은 안 보인다' }
const NEXT = { taskId: 2, title: '빨래 널기', description: '' }
const BUTTON_NAME = '완료하기 지금 할 일'

function stubReducedMotion(matches) {
  window.matchMedia = vi.fn((media) => ({
    matches: matches && media === '(prefers-reduced-motion: reduce)',
    media,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

function renderTask(props = {}) {
  return render(
    <NowHeroCard
      state="task"
      task={TASK}
      dueText="12:00"
      overdue={false}
      description={TASK.description}
      onComplete={vi.fn()}
      {...props}
    />,
  )
}

const checkBox = () => screen.getByTestId('big-check-box')

beforeEach(() => {
  delete window.matchMedia
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete window.matchMedia
})

describe('NowHeroCard', () => {
  it('task 상태: 라벨·제목·마감(warn)·설명 한 줄·완료하기 버튼', () => {
    renderTask()
    const hero = screen.getByRole('region', { name: '지금 할 일' })
    expect(hero).toHaveClass('hero-box', 'px-frame', 'bg-card')

    const label = screen.getByText('지금 할 일', { selector: 'p' })
    expect(label).toHaveClass('font-galmuri', 'font-bold', 'text-primary')

    const title = screen.getByText(TASK.title)
    expect(title).toHaveClass('font-galmuri', 'font-bold', 'text-[1.625rem]')
    expect(title).not.toHaveClass('line-through')

    const due = screen.getByText('12:00 마감')
    expect(due).toHaveClass('font-dungeon', 'text-warn')
    expect(due).not.toHaveClass('text-danger')

    const desc = screen.getByText('핵심 메시지부터')
    expect(desc).toHaveClass('truncate', 'text-sub')
    expect(screen.queryByText(/둘째 줄/)).not.toBeInTheDocument()

    const button = screen.getByRole('button', { name: BUTTON_NAME })
    expect(button).toBeEnabled()
    expect(checkBox()).toHaveAttribute('data-state', 'rest')
    expect(screen.getByText('완료하기')).toHaveClass('font-galmuri', 'font-bold', 'text-primary')
  })

  it('마감이 지나면 마감 지남을 위험색으로', () => {
    renderTask({ overdue: true, dueText: '어제 18:00' })
    const due = screen.getByText('어제 18:00 마감 지남')
    expect(due).toHaveClass('font-dungeon', 'text-danger')
    expect(due).not.toHaveClass('text-warn')
  })

  it('완료를 누르면 체크를 보인 뒤 onComplete를 한 번만 부른다', async () => {
    vi.useFakeTimers()
    const rect = { left: 10, top: 20, width: 64, height: 64, right: 74, bottom: 84, x: 10, y: 20 }
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect)
    const onComplete = vi.fn(() => Promise.resolve())
    renderTask({ onComplete })

    const button = screen.getByRole('button', { name: BUTTON_NAME })
    fireEvent.click(button)
    fireEvent.click(button)

    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete.mock.calls[0][0]).toBe(TASK)
    expect(onComplete.mock.calls[0][1]).toBe(rect)
    expect(checkBox()).toHaveAttribute('data-state', 'done')
    expect(screen.getByText(TASK.title)).toHaveClass('line-through', 'text-sub')
    expect(screen.getByRole('region', { name: '지금 할 일' })).toHaveAttribute('aria-busy', 'true')

    await act(() => vi.advanceTimersByTimeAsync(549))
    expect(checkBox()).toHaveAttribute('data-state', 'done')
    fireEvent.click(button)
    expect(onComplete).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(checkBox()).toHaveAttribute('data-state', 'rest')
    expect(screen.getByText(TASK.title)).not.toHaveClass('line-through')
    expect(screen.getByRole('region', { name: '지금 할 일' })).not.toHaveAttribute('aria-busy')

    fireEvent.click(button)
    expect(onComplete).toHaveBeenCalledTimes(2)
  })

  it('onComplete가 끝난 뒤부터 550ms를 센다', async () => {
    vi.useFakeTimers()
    let resolve
    const onComplete = vi.fn(() => new Promise((r) => { resolve = r }))
    renderTask({ onComplete })
    fireEvent.click(screen.getByRole('button', { name: BUTTON_NAME }))

    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(checkBox()).toHaveAttribute('data-state', 'done')

    await act(async () => { resolve() })
    await act(() => vi.advanceTimersByTimeAsync(549))
    expect(checkBox()).toHaveAttribute('data-state', 'done')
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(checkBox()).toHaveAttribute('data-state', 'rest')
  })

  it('체크가 끝날 때까지 끝낸 일을 붙잡고, 다음 일은 체크된 채로 보이지 않는다', async () => {
    vi.useFakeTimers()
    const onComplete = vi.fn(() => Promise.resolve())
    const { rerender } = renderTask({ onComplete })
    fireEvent.click(screen.getByRole('button', { name: BUTTON_NAME }))

    const nextProps = { state: 'task', task: NEXT, dueText: '18:00', overdue: false, description: NEXT.description, onComplete }
    rerender(<NowHeroCard {...nextProps} />)
    await act(() => vi.advanceTimersByTimeAsync(300))

    expect(screen.getByText(TASK.title)).toHaveClass('line-through')
    expect(screen.getByText('12:00 마감')).toBeInTheDocument()
    expect(screen.queryByText(NEXT.title)).not.toBeInTheDocument()
    expect(checkBox()).toHaveAttribute('data-state', 'done')

    await act(() => vi.advanceTimersByTimeAsync(250))
    expect(screen.queryByText(TASK.title)).not.toBeInTheDocument()
    expect(screen.getByText(NEXT.title)).not.toHaveClass('line-through')
    expect(screen.getByText('18:00 마감')).toBeInTheDocument()
    expect(checkBox()).toHaveAttribute('data-state', 'rest')
  })

  it('reduced motion이면 기다리지 않는다', async () => {
    vi.useFakeTimers()
    stubReducedMotion(true)
    const onComplete = vi.fn(() => Promise.resolve())
    renderTask({ onComplete })
    fireEvent.click(screen.getByRole('button', { name: BUTTON_NAME }))
    expect(checkBox()).toHaveAttribute('data-state', 'done')

    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(checkBox()).toHaveAttribute('data-state', 'rest')
    expect(screen.getByText(TASK.title)).not.toHaveClass('line-through')
  })

  it('onComplete가 실패하면 기다리지 않고 원래대로 돌린다', async () => {
    vi.useFakeTimers()
    const onComplete = vi.fn(() => Promise.reject(new Error('network')))
    renderTask({ onComplete })
    fireEvent.click(screen.getByRole('button', { name: BUTTON_NAME }))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(checkBox()).toHaveAttribute('data-state', 'rest')
    expect(screen.getByText(TASK.title)).not.toHaveClass('line-through')
  })

  it('붙잡는 도중 사라지면 타이머를 지우고 경고 없이 끝난다', async () => {
    vi.useFakeTimers()
    const consoleError = vi.spyOn(console, 'error')
    const onComplete = vi.fn(() => Promise.resolve())
    const { unmount } = renderTask({ onComplete })
    fireEvent.click(screen.getByRole('button', { name: BUTTON_NAME }))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(vi.getTimerCount()).toBe(1)

    unmount()
    expect(vi.getTimerCount()).toBe(0)
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('onComplete를 기다리는 도중 사라지면 끝난 뒤에도 타이머를 걸지 않는다', async () => {
    vi.useFakeTimers()
    const consoleError = vi.spyOn(console, 'error')
    let resolve
    const onComplete = vi.fn(() => new Promise((r) => { resolve = r }))
    const { unmount } = renderTask({ onComplete })
    fireEvent.click(screen.getByRole('button', { name: BUTTON_NAME }))
    unmount()

    await act(async () => { resolve() })
    expect(vi.getTimerCount()).toBe(0)
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('마지막 일을 끝내 완주로 바뀌면 포커스를 히어로 제목으로 옮긴다', async () => {
    vi.useFakeTimers()
    const onComplete = vi.fn(() => Promise.resolve())
    const { rerender } = renderTask({ onComplete })
    const button = screen.getByRole('button', { name: BUTTON_NAME })
    button.focus()
    fireEvent.click(button)
    rerender(<NowHeroCard state="done" nextText="남은 할 일이 없어요" onComplete={onComplete} />)
    await act(() => vi.advanceTimersByTimeAsync(550))

    const title = screen.getByText('오늘 할 일을 다 끝냈어요')
    expect(title).toHaveFocus()
    expect(title).toHaveAttribute('tabindex', '-1')
  })

  it('done 상태: 완주 그림·"오늘 할 일을 다 끝냈어요"·다음 할 일 줄', () => {
    const { container } = render(
      <NowHeroCard state="done" nextText="다음은 내일 09:00 빨래 널기" onComplete={vi.fn()} />,
    )
    expect(screen.getByText('지금 할 일', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('오늘 할 일을 다 끝냈어요')).toHaveClass('font-galmuri', 'font-bold')
    expect(screen.getByText('다음은 내일 09:00 빨래 널기')).toHaveClass('truncate', 'text-sub')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    const art = container.querySelector('svg[viewBox="0 0 32 32"]')
    expect(art).not.toBeNull()
    expect(art).toHaveAttribute('aria-hidden', 'true')
    expect(art).toHaveAttribute('width', '64')
  })

  it('empty 상태: 비활성 버튼과 "지금 할 일이 없어요"', () => {
    const { rerender } = render(<NowHeroCard state="empty" nextText="남은 할 일이 없어요" onComplete={vi.fn()} />)
    expect(screen.getByText('지금 할 일이 없어요')).toHaveClass('font-galmuri', 'font-bold')
    expect(screen.getByRole('button', { name: BUTTON_NAME })).toBeDisabled()
    expect(screen.getByText('남은 할 일이 없어요')).toHaveClass('text-sub')

    rerender(<NowHeroCard state="empty" onComplete={vi.fn()} />)
    expect(screen.queryByText('남은 할 일이 없어요')).not.toBeInTheDocument()
  })

  it('설명이 없으면 설명 줄이 없다', () => {
    const { container, rerender } = renderTask({ description: undefined })
    expect(container.querySelector('.truncate')).toBeNull()
    rerender(<NowHeroCard state="task" task={TASK} dueText="12:00" description={'\n  \n'} onComplete={vi.fn()} />)
    expect(container.querySelector('.truncate')).toBeNull()
  })

  it('마감 글자가 없으면 마감 줄이 없다', () => {
    renderTask({ dueText: null })
    expect(screen.queryByText(/마감/)).not.toBeInTheDocument()
  })
})
