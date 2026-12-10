// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import FloatingPlanet from './FloatingPlanet'
import { PLANET_SPRITES, spriteFor } from '../../shop/registry'
import { crispPx } from '../../utils/crispPx'

const stylesheet = postcss.parse(readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8'))

function declarationsFor(selector) {
  const decls = {}
  stylesheet.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && rule.parent.name === 'media') return
    if (!rule.selectors.includes(selector)) return
    for (const node of rule.nodes) if (node.type === 'decl') decls[node.prop] = node.value
  })
  expect(Object.keys(decls).length, `${selector} 규칙`).toBeGreaterThan(0)
  return decls
}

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
    expect(container.firstChild).not.toHaveClass('is-run')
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

  it('프레임 있는 행성도 run이 아니면 프레임을 멈춘다', () => {
    const whale = spriteFor(PLANET_SPRITES, 'planet.whale')
    const { container } = render(<FloatingPlanet state="rest" sprite={whale} />)
    expect(container.firstChild).not.toHaveClass('is-run')
    expect(container.querySelector('.dump-pstage .pixel-sprite-anim')).not.toBeNull()
    // 프레임 넘김은 PixelSprite의 .pixel-sprite-anim이 건다 — 멈춘 무대 안에서는 첫 프레임에 선다
    expect(declarationsFor('.dump-pstage:not(.is-run) .pixel-sprite-anim')).toMatchObject({ animation: 'none' })
  })

  it.each([1, 1.25, 1.75, 0.9])('무대는 행성 크기를 담는다(dpr %s)', (dpr) => {
    vi.stubGlobal('devicePixelRatio', dpr)
    const size = crispPx(64, 32, dpr)
    const { container } = render(<FloatingPlanet state="run" sprite={def} />)
    const stage = container.firstChild
    const px = (value) => Number.parseFloat(value)
    // 행성은 (24, 6)에서 시작하고 위로 4px까지 떠오른다
    expect(px(stage.style.height)).toBeGreaterThanOrEqual(6 + size)
    expect(px(stage.style.width)).toBeGreaterThanOrEqual(24 + size + 24)
    for (const star of container.querySelectorAll('.dump-st')) {
      const left = px(star.style.left)
      const top = px(star.style.top)
      const insidePlanet = left + 2 > 24 && left < 24 + size && top + 2 > 6 && top < 6 + size
      expect(insidePlanet, `${star.className} (${left}, ${top})`).toBe(false)
      expect(left + 2).toBeLessThanOrEqual(px(stage.style.width))
      expect(top + 2).toBeLessThanOrEqual(px(stage.style.height))
    }
  })

  it('dpr 1이면 시안 무대 112×72와 별 자리 그대로다', () => {
    vi.stubGlobal('devicePixelRatio', 1)
    const { container } = render(<FloatingPlanet state="run" sprite={def} />)
    expect(container.firstChild.style.width).toBe('112px')
    expect(container.firstChild.style.height).toBe('72px')
    const stars = [...container.querySelectorAll('.dump-st')].map((s) => [s.style.left, s.style.top])
    expect(stars).toEqual([['6px', '18px'], ['100px', '8px'], ['94px', '56px']])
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
