// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import PixelIcon from './PixelIcon'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const fills = (c) => [...c.querySelectorAll('path')].map((p) => p.getAttribute('fill'))

describe('PixelIcon', () => {
  it('24칸 viewBox·crispEdges·요청 크기로 그린다', () => {
    const { container } = render(<PixelIcon name="plus" size={48} />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges')
    expect(svg.getAttribute('width')).toBe('48')
    expect(svg.getAttribute('height')).toBe('48')
  })

  it('cat 아이콘은 외곽선·안 두 겹을 카테고리색에서 파생한다', () => {
    const { container } = render(<PixelIcon name="work" cat="#5B84AE" />)
    expect(fills(container)).toEqual([
      'color-mix(in srgb, #5B84AE 62%, #1A120C)',
      'color-mix(in srgb, #5B84AE 42%, #FFFFFF)',
    ])
  })

  it('cat 아이콘에 cat이 없으면 console.error', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PixelIcon name="work" />)
    expect(err).toHaveBeenCalled()
  })

  it('gold 아이콘은 #7A4A0A·#F5C842 고정, 다크에서도 같다', () => {
    document.documentElement.setAttribute('data-theme', 'dark')
    const { container } = render(<PixelIcon name="coin" />)
    expect(fills(container)).toEqual(['#7A4A0A', '#F5C842'])
    document.documentElement.removeAttribute('data-theme')
  })

  it('warn 아이콘은 #7A3A12·#F6D9A8 두 겹', () => {
    const { container } = render(<PixelIcon name="clock" />)
    expect(fills(container)).toEqual(['#7A3A12', '#F6D9A8'])
  })

  it('mono 아이콘은 currentColor 한 겹', () => {
    const { container } = render(<PixelIcon name="plus" />)
    expect(fills(container)).toEqual(['currentColor'])
  })

  it('art 아이콘은 레이어별 색을 그대로 쓴다', () => {
    const { container } = render(<PixelIcon name="calendar" />)
    const ps = [...container.querySelectorAll('path')]
    expect(ps.length).toBeGreaterThan(1)
    expect(ps.every((p) => /^#[0-9A-Fa-f]{6}$/.test(p.getAttribute('fill')))).toBe(true)
  })

  it('title 없으면 aria-hidden, 있으면 role=img', () => {
    const { container, rerender } = render(<PixelIcon name="plus" />)
    expect(container.querySelector('svg').getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelector('title')).toBeNull()
    rerender(<PixelIcon name="plus" title="추가" />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-hidden')).toBeNull()
    expect(container.querySelector('title').textContent).toBe('추가')
  })

  it('24 배수가 아닌 크기는 console.error', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PixelIcon name="plus" size={30} />)
    expect(err).toHaveBeenCalledWith('PixelIcon: size must be a multiple of 24')
  })

  it('없는 이름은 throw', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<PixelIcon name="nope" />)).toThrow()
  })
})
