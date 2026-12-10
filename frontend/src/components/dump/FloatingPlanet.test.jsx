// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import FloatingPlanet from './FloatingPlanet'
import { PLANET_SPRITES, spriteFor } from '../../shop/registry'
import { crispPx } from '../../utils/crispPx'

function stubReducedMotion(reduce) {
  window.matchMedia = vi.fn((query) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

afterEach(() => {
  cleanup()
  delete window.matchMedia
  vi.unstubAllGlobals()
})

const def = PLANET_SPRITES.default

describe('FloatingPlanet', () => {
  it('run이면_움직임_클래스가_있다', () => {
    const { container } = render(<FloatingPlanet state="run" sprite={def} />)
    const stage = container.firstChild
    expect(stage.className).toContain('dump-pstage')
    expect(stage.className).toContain('is-run')
    expect(stage.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelectorAll('.dump-st')).toHaveLength(3)
  })

  it('rest면_움직임_클래스가_없다', () => {
    const { container } = render(<FloatingPlanet state="rest" sprite={def} />)
    expect(container.firstChild.className).not.toContain('is-run')
  })

  it('움직임_줄이기면_정적', () => {
    stubReducedMotion(true)
    const { container } = render(<FloatingPlanet state="run" sprite={def} />)
    expect(container.firstChild.className).not.toContain('is-run')
    expect(container.innerHTML).not.toMatch(/animation/)
  })

  it('움직임 줄이기가 아니면 matchMedia가 있어도 움직인다', () => {
    stubReducedMotion(false)
    const { container } = render(<FloatingPlanet state="run" sprite={def} />)
    expect(container.firstChild.className).toContain('is-run')
  })

  it('장착_코드로_그림을_고른다', () => {
    const ringed = spriteFor(PLANET_SPRITES, 'planet.ringed')
    const { container, rerender } = render(<FloatingPlanet state="run" sprite={ringed} />)
    expect(container.querySelector('img').getAttribute('src')).toBe(ringed.img)
    expect(ringed.img).not.toBe(def.img)
    rerender(<FloatingPlanet state="run" sprite={spriteFor(PLANET_SPRITES, undefined)} />)
    expect(container.querySelector('img').getAttribute('src')).toBe(PLANET_SPRITES.default.img)
  })

  it('프레임 있는 행성은 프레임 시트로 그린다', () => {
    const whale = spriteFor(PLANET_SPRITES, 'planet.whale')
    const { container } = render(<FloatingPlanet state="run" sprite={whale} />)
    expect(container.querySelector('.pixel-sprite-strip')).not.toBeNull()
  })

  it('크기는_crispPx(64,32,dpr)', () => {
    vi.stubGlobal('devicePixelRatio', 1)
    const { container, unmount } = render(<FloatingPlanet state="run" sprite={def} />)
    expect(container.querySelector('.dump-pl').style.width).toBe('64px')
    unmount()
    vi.stubGlobal('devicePixelRatio', 1.25)
    const size = crispPx(64, 32, 1.25)
    const second = render(<FloatingPlanet state="run" sprite={def} />)
    expect(size).toBeCloseTo(76.8)
    expect(second.container.querySelector('.dump-pl').style.width).toBe(`${size}px`)
    expect(second.container.querySelector('img').style.height).toBe(`${size}px`)
  })
})
