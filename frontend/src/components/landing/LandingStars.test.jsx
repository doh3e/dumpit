/* @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LandingStars from './LandingStars'

function mount(solidRect) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    if (this.dataset.testid === 'land-stars') return { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }
    if ('landSolid' in this.dataset && solidRect) return solidRect
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
  })
  return render(
    <div>
      <LandingStars />
      <div data-land-solid />
    </div>,
  )
}

describe('LandingStars', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('가릴 것이 없으면 46개를 그리고 스크린리더에서 숨긴다', () => {
    mount(null)
    const layer = screen.getByTestId('land-stars')
    expect(layer).toHaveAttribute('aria-hidden', 'true')
    expect(layer.querySelectorAll('.land-star')).toHaveLength(46)
    for (const star of layer.querySelectorAll('.land-star')) {
      const x = parseFloat(star.style.left)
      expect(x <= 18 || x >= 82).toBe(true)
    }
  })

  it('[data-land-solid] 요소와 겹치는 별은 그리지 않는다', () => {
    mount({ left: 0, top: 0, right: 1000, bottom: 500, width: 1000, height: 500 })
    const stars = [...screen.getByTestId('land-stars').querySelectorAll('.land-star')]
    expect(stars.length).toBeGreaterThan(0)
    expect(stars.length).toBeLessThan(46)
    for (const star of stars) expect(parseFloat(star.style.top) / 100 * 1000 - 3 + 9 + 4).toBeGreaterThan(500)
  })
})
