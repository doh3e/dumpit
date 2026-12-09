// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import HotSpot from './HotSpot'

afterEach(cleanup)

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
})
