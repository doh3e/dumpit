// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HotSpot, { HotSpotGroup } from './HotSpot'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderHotSpot() {
  render(
    <div>
      <HotSpot n={1} title="브레인덤프">할 일을 섞어서 적으면 돼요.</HotSpot>
      <button type="button">바깥</button>
    </div>,
  )
  return screen.getByRole('button', { name: '설명 1: 브레인덤프' })
}

describe('HotSpot', () => {
  it('번호 칸은 44px 조작 영역이 있는 버튼이고 처음엔 닫혀 있다', () => {
    const hot = renderHotSpot()
    expect(hot).toHaveTextContent('1')
    expect(hot).toHaveClass('px-hit')
    expect(hot).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('할 일을 섞어서 적으면 돼요.')).toBeNull()
  })

  it('누르면 번호·굵은 제목·설명 말풍선을 열고 다시 누르면 닫는다', () => {
    const hot = renderHotSpot()
    fireEvent.click(hot)
    expect(hot).toHaveAttribute('aria-expanded', 'true')
    const bubble = document.getElementById(hot.getAttribute('aria-controls'))
    expect(bubble).toHaveClass('px-pop')
    expect(bubble).toHaveTextContent('1브레인덤프할 일을 섞어서 적으면 돼요.')
    expect(bubble.querySelector('b')).toHaveTextContent('브레인덤프')
    fireEvent.click(hot)
    expect(hot).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('할 일을 섞어서 적으면 돼요.')).toBeNull()
  })

  it('Escape로 닫는다', () => {
    const hot = renderHotSpot()
    fireEvent.click(hot)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(hot).toHaveAttribute('aria-expanded', 'false')
  })

  it('바깥을 누르면 닫고, 말풍선 안을 누르면 닫지 않는다', () => {
    const hot = renderHotSpot()
    fireEvent.click(hot)
    fireEvent.pointerDown(screen.getByText('할 일을 섞어서 적으면 돼요.'))
    expect(hot).toHaveAttribute('aria-expanded', 'true')
    fireEvent.pointerDown(screen.getByRole('button', { name: '바깥' }))
    expect(hot).toHaveAttribute('aria-expanded', 'false')
  })

  it('포커스가 번호 칸·말풍선 밖으로 나가면 닫는다', () => {
    const hot = renderHotSpot()
    act(() => { hot.focus() })
    fireEvent.click(hot)
    expect(hot).toHaveAttribute('aria-expanded', 'true')
    act(() => { screen.getByRole('button', { name: '바깥' }).focus() })
    expect(hot).toHaveAttribute('aria-expanded', 'false')
  })

  it('창 크기가 바뀌면 말풍선 자리를 다시 잰다', () => {
    let windowWidth = 600
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const box = (left, width) => ({ left, right: left + width, top: 0, bottom: 20, width, height: 20, x: left, y: 0 })
      if (this.classList.contains('px-window')) return box(0, windowWidth)
      if (this.classList.contains('sbx-hot-wrap')) return box(250, 20)
      if (this.classList.contains('sbx-tip')) return box(0, 230)
      return box(0, 0)
    })
    render(
      <div className="px-window">
        <HotSpot n={1} title="브레인덤프">설명</HotSpot>
      </div>,
    )
    fireEvent.click(screen.getByRole('button', { name: '설명 1: 브레인덤프' }))
    const bubble = document.querySelector('.sbx-tip')
    expect(bubble).not.toHaveAttribute('data-below')

    windowWidth = 300
    act(() => { window.dispatchEvent(new Event('resize')) })
    expect(bubble).toHaveAttribute('data-below')
    expect(bubble.style.left).toBe('-188px')
  })
})

describe('HotSpotGroup', () => {
  function renderGroup() {
    render(
      <HotSpotGroup>
        <HotSpot n={3} title="하루 제목">요약해요.</HotSpot>
        <HotSpot n={4} title="완료 체크">끝내요.</HotSpot>
      </HotSpotGroup>,
    )
    return [
      screen.getByRole('button', { name: '설명 3: 하루 제목' }),
      screen.getByRole('button', { name: '설명 4: 완료 체크' }),
    ]
  }

  it('키보드로 다른 번호 칸을 열면(pointerdown 없는 click) 앞의 말풍선이 닫힌다', () => {
    const [three, four] = renderGroup()
    fireEvent.click(three)
    expect(three).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(four)
    expect(four).toHaveAttribute('aria-expanded', 'true')
    expect(three).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('요약해요.')).toBeNull()
  })

  it('Tab으로 다음 번호 칸에 가면 열린 말풍선이 닫히고, Enter로 그 칸을 연다', () => {
    const [three, four] = renderGroup()
    act(() => { three.focus() })
    fireEvent.click(three)
    act(() => { four.focus() })
    expect(three).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(four)
    expect(four).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(four).toHaveAttribute('aria-expanded', 'false')
    expect(three).toHaveAttribute('aria-expanded', 'false')
  })
})
