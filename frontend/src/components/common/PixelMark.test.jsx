// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import PixelMark from './PixelMark'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('PixelMark', () => {
  it('check 경로와 속성', () => {
    const { container } = render(<PixelMark name="check" />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 12 12')
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.querySelector('path').getAttribute('fill')).toBe('currentColor')
    expect(svg.querySelector('path').getAttribute('d')).toBe(
      'M1 5h2v2h-2zM2 6h2v2h-2zM3 7h2v2h-2zM4 8h2v2h-2zM5 7h2v2h-2zM6 6h2v2h-2zM7 5h2v2h-2zM8 4h2v2h-2zM9 3h2v2h-2zM10 2h2v2h-2z',
    )
  })

  it('chevron 경로', () => {
    const { container } = render(<PixelMark name="chevron" />)
    expect(container.querySelector('path').getAttribute('d')).toBe(
      'M2 4h2v1h-2zM3 5h2v1h-2zM4 6h2v1h-2zM5 7h2v1h-2zM6 6h2v1h-2zM7 5h2v1h-2zM8 4h2v1h-2z',
    )
  })

  it('close는 시안 경로', () => {
    const { container } = render(<PixelMark name="close" />)
    expect(container.querySelector('path').getAttribute('d')).toBe(
      'M2 2h2v2h-2zM3 3h2v2h-2zM4 4h2v2h-2zM5 5h2v2h-2zM6 6h2v2h-2zM7 7h2v2h-2zM8 8h2v2h-2zM8 2h2v2h-2zM7 3h2v2h-2zM6 4h2v2h-2zM5 5h2v2h-2zM4 6h2v2h-2zM3 7h2v2h-2zM2 8h2v2h-2z',
    )
  })

  it('plus는 시안 경로', () => {
    const { container } = render(<PixelMark name="plus" />)
    expect(container.querySelector('path').getAttribute('d')).toBe('M5 2h2v3h3v2h-3v3h-2v-3h-3v-2h3z')
  })

  it('size=48은 dpr 1에서 48', () => {
    const { container } = render(<PixelMark name="check" size={48} />)
    expect(container.querySelector('svg').getAttribute('width')).toBe('48')
  })

  it('12의 배수가 아니면 console.error', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PixelMark name="check" size={20} />)
    expect(err).toHaveBeenCalledWith('PixelMark: size must be a multiple of 12')
  })
})
