// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import PixelLogo from './PixelLogo'
import { LOGOS } from '../../assets/pixel/logo.generated'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.devicePixelRatio = 1
})

const paths = (c) => [...c.querySelectorAll('path')].map((p) => ({ color: p.getAttribute('fill'), d: p.getAttribute('d') }))

describe('PixelLogo', () => {
  it('기본은 글자 로고 85×29 viewBox·crispEdges·1배 크기다', () => {
    const { container } = render(<PixelLogo />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 85 29')
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges')
    expect(svg.getAttribute('width')).toBe('85')
    expect(svg.getAttribute('height')).toBe('29')
  })

  it('scale 2 → width 170·height 58', () => {
    const { container } = render(<PixelLogo scale={2} />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('width')).toBe('170')
    expect(svg.getAttribute('height')).toBe('58')
  })

  it('행성 로고는 112×84 격자를 정수배로 그린다', () => {
    const { container } = render(<PixelLogo variant="planet" scale={3} />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 112 84')
    expect(svg.getAttribute('width')).toBe('336')
    expect(svg.getAttribute('height')).toBe('252')
  })

  it.each(['text', 'planet'])('%s 로고 층을 데이터 순서·색 그대로 그린다', (variant) => {
    const { container } = render(<PixelLogo variant={variant} />)
    expect(paths(container)).toEqual(LOGOS[variant].layers.map(({ color, d }) => ({ color, d })))
  })

  it('접근성 이름은 기본 "덤핏"이다', () => {
    render(<PixelLogo variant="planet" />)
    const img = screen.getByRole('img', { name: '덤핏' })
    expect(img.tagName.toLowerCase()).toBe('svg')
    expect(img.getAttribute('aria-hidden')).toBeNull()
  })

  it('title을 비우면 장식으로 숨긴다', () => {
    const { container } = render(<PixelLogo title="" />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('role')).toBeNull()
    expect(container.querySelector('title')).toBeNull()
  })

  it('dpr 1.5에서 scale 1은 물리 픽셀 정수배(2배)로 그린다', () => {
    window.devicePixelRatio = 1.5
    const { container } = render(<PixelLogo />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('width')).toBe(String((85 * 2) / 1.5))
    expect(svg.getAttribute('height')).toBe(String((29 * 2) / 1.5))
    expect(svg.getAttribute('viewBox')).toBe('0 0 85 29')
  })

  it('dpr 0.9에서 scale 1은 물리 1배(85/0.9 CSS px)로 그린다', () => {
    window.devicePixelRatio = 0.9
    const { container } = render(<PixelLogo />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('width')).toBe(String(85 / 0.9))
    expect(svg.getAttribute('height')).toBe(String(29 / 0.9))
  })

  it.each([1.5, 0, -2])('정수 1 이상이 아닌 scale %s은 console.error', (scale) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PixelLogo scale={scale} />)
    expect(err).toHaveBeenCalledWith('PixelLogo: scale must be a positive integer')
  })

  it('정수 scale은 console.error가 없다', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PixelLogo scale={4} />)
    expect(err).not.toHaveBeenCalled()
  })

  it('없는 variant는 throw', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<PixelLogo variant="toString" />)).toThrow('PixelLogo: unknown variant "toString"')
  })
})
