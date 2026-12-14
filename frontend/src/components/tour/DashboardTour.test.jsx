/* @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DashboardTour from './DashboardTour'
import { TOUR_STEPS } from './tourState'

function setupTargets({ desktop = true } = {}) {
  const wrapper = document.createElement('div')
  wrapper.innerHTML = `
    <div data-tour="hero-area">hero</div>
    <div data-testid="dashboard-orbit">orbit</div>
    <div data-tour="tasks-calendar">tasks</div>
    <div data-tour="sidebar">sidebar</div>
    <button data-tour="menu-button">menu</button>
  `
  document.body.appendChild(wrapper)

  const rectOf = (left, top, width, height) => () => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON() {},
  })

  wrapper.querySelector('[data-tour="hero-area"]').getBoundingClientRect = rectOf(220, 120, 800, 200)
  wrapper.querySelector('[data-testid="dashboard-orbit"]').getBoundingClientRect = rectOf(220, 340, 800, 90)
  wrapper.querySelector('[data-tour="tasks-calendar"]').getBoundingClientRect = rectOf(220, 450, 800, 260)
  wrapper.querySelector('[data-tour="sidebar"]').getBoundingClientRect = desktop
    ? rectOf(0, 80, 204, 680)
    : rectOf(0, 0, 0, 0)
  wrapper.querySelector('[data-tour="menu-button"]').getBoundingClientRect = desktop
    ? rectOf(0, 0, 0, 0)
    : rectOf(12, 16, 44, 44)

  return wrapper
}

describe('DashboardTour', () => {
  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
  })

  it('웹 4단계 제목·문구·단계 번호를 순서대로 표시하고 마지막 단계는 [건너뛰기] 없이 [시작하기]와 안내를 둔다', () => {
    setupTargets({ desktop: true })
    const onFinish = vi.fn()
    const onSkip = vi.fn()

    render(<DashboardTour open onFinish={onFinish} onSkip={onSkip} />)

    expect(TOUR_STEPS).toHaveLength(4)

    for (let i = 0; i < 3; i += 1) {
      const dialog = screen.getByRole('dialog', { name: `화면 둘러보기 ${i + 1} / 4` })
      expect(dialog).toHaveClass('px-pop')
      expect(within(dialog).getByText(TOUR_STEPS[i].title)).toBeInTheDocument()
      expect(within(dialog).getByText(TOUR_STEPS[i].body)).toBeInTheDocument()
      expect(within(dialog).getByText(`${i + 1} / 4`)).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: '건너뛰기' })).toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: '다음' }))
    }

    const lastDialog = screen.getByRole('dialog', { name: '화면 둘러보기 4 / 4' })
    expect(within(lastDialog).getByText('왼쪽 메뉴')).toBeInTheDocument()
    expect(within(lastDialog).queryByRole('button', { name: '건너뛰기' })).not.toBeInTheDocument()
    expect(within(lastDialog).getByText('다시 보기: 도움말')).toBeInTheDocument()

    fireEvent.click(within(lastDialog).getByRole('button', { name: '시작하기' }))
    expect(onFinish).toHaveBeenCalledOnce()
    expect(onSkip).not.toHaveBeenCalled()
  })

  it('Enter로 다음/시작하기, Esc로 건너뛰기, Tab 포커스 트랩이 동작하고 덮개 클릭은 닫히지 않는다', () => {
    setupTargets({ desktop: true })
    const onFinish = vi.fn()
    const onSkip = vi.fn()

    render(<DashboardTour open onFinish={onFinish} onSkip={onSkip} />)

    // 덮개 클릭은 닫히지 않음
    fireEvent.click(screen.getByTestId('tour-backdrop'))
    expect(onSkip).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: '화면 둘러보기 1 / 4' })).toBeInTheDocument()

    // 포커스 트랩 (다음 → Tab → 건너뛰기 → Shift+Tab → 다음)
    const nextBtn = screen.getByRole('button', { name: '다음' })
    const skipBtn = screen.getByRole('button', { name: '건너뛰기' })
    expect(nextBtn).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(skipBtn).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(nextBtn).toHaveFocus()

    // Enter로 다음 단계 이동
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(screen.getByRole('dialog', { name: '화면 둘러보기 2 / 4' })).toBeInTheDocument()

    // Esc로 건너뛰기
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onSkip).toHaveBeenCalledOnce()
  })

  it('좁은 화면(사이드바 숨김)에서는 4단계 스포트라이트가 메뉴 버튼(☰)을 가리킨다', () => {
    setupTargets({ desktop: false })
    render(<DashboardTour open onFinish={vi.fn()} onSkip={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    fireEvent.click(screen.getByRole('button', { name: '다음' }))

    const spot = screen.getByTestId('tour-spotlight')
    // menu-button rect (12, 16, 44, 44) + SPOT_PAD 4px
    expect(spot).toHaveStyle({ left: '8px', top: '12px', width: '52px', height: '52px' })
  })
})
