// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import PixelArt from './PixelArt'
import { PIXEL_ART } from '../../assets/pixel/icons.generated'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.devicePixelRatio = 1
})

const paths = (c) => [...c.querySelectorAll('path')].map((p) => ({ color: p.getAttribute('fill'), d: p.getAttribute('d') }))

describe('PixelArt', () => {
  it('완주 그림은 32칸 viewBox·crispEdges·1배 크기다', () => {
    const { container } = render(<PixelArt name="finish" />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 32 32')
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges')
    expect(svg.getAttribute('width')).toBe('32')
    expect(svg.getAttribute('height')).toBe('32')
  })

  it('scale 3 → 96×96', () => {
    const { container } = render(<PixelArt name="finish" scale={3} />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('width')).toBe('96')
    expect(svg.getAttribute('height')).toBe('96')
  })

  it('층을 데이터 순서·색 그대로 그린다', () => {
    const { container } = render(<PixelArt name="finish" />)
    expect(paths(container)).toEqual(PIXEL_ART.finish.layers.map(({ color, d }) => ({ color, d })))
  })

  it('title이 있으면 그 이름의 img다', () => {
    render(<PixelArt name="finish" title="완주" />)
    const img = screen.getByRole('img', { name: '완주' })
    expect(img.tagName.toLowerCase()).toBe('svg')
    expect(img.getAttribute('aria-hidden')).toBeNull()
  })

  it('title이 없으면 장식으로 숨긴다', () => {
    const { container } = render(<PixelArt name="finish" />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('role')).toBeNull()
    expect(container.querySelector('title')).toBeNull()
  })

  it('className을 svg에 넘긴다', () => {
    const { container } = render(<PixelArt name="finish" className="hero-art" />)
    expect(container.querySelector('svg').getAttribute('class')).toBe('hero-art')
  })

  it('dpr 1.5에서 scale 2는 물리 픽셀 정수배(3배)로 그린다', () => {
    window.devicePixelRatio = 1.5
    const { container } = render(<PixelArt name="finish" scale={2} />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('width')).toBe(String((32 * 3) / 1.5))
    expect(svg.getAttribute('height')).toBe(String((32 * 3) / 1.5))
    expect(svg.getAttribute('viewBox')).toBe('0 0 32 32')
  })

  it('dpr 1.5에서 scale 1은 물리 2배(64/1.5 CSS px)로 그린다', () => {
    window.devicePixelRatio = 1.5
    const { container } = render(<PixelArt name="finish" />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('width')).toBe(String((32 * 2) / 1.5))
    expect(svg.getAttribute('height')).toBe(String((32 * 2) / 1.5))
  })

  it.each([1.5, 0, -2])('정수 1 이상이 아닌 scale %s은 console.error', (scale) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PixelArt name="finish" scale={scale} />)
    expect(err).toHaveBeenCalledWith('PixelArt: scale must be a positive integer')
  })

  it('정수 scale은 console.error가 없다', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PixelArt name="finish" scale={4} />)
    expect(err).not.toHaveBeenCalled()
  })

  it.each(['nope', 'toString'])('없는 이름 %s는 throw', (name) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<PixelArt name={name} />)).toThrow(`PixelArt: unknown art "${name}"`)
  })
})
