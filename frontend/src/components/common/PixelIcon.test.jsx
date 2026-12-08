// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import PixelIcon from './PixelIcon'
import { CAT_DUOTONE, PIXEL_ICONS } from '../../assets/pixel/icons.generated'

const indexCss = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const fills = (c) => [...c.querySelectorAll('path')].map((p) => p.getAttribute('fill'))

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

function resolveSrgbMix(value) {
  const m = value.match(/^color-mix\(in srgb, (#[0-9A-Fa-f]{6}) (\d+)%, (#[0-9A-Fa-f]{6})\)$/)
  if (!m) throw new Error(`not an srgb color-mix: ${value}`)
  const [a, p, b] = [rgb(m[1]), Number(m[2]), rgb(m[3])]
  const channels = a.map((c, i) => Math.round((c * p + b[i] * (100 - p)) / 100))
  return `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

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

  it('앱용 CAT_DUOTONE은 index.css --cat에 이 컴포넌트의 color-mix를 적용한 색과 같다', () => {
    const catKeys = Object.keys(PIXEL_ICONS).filter((key) => PIXEL_ICONS[key].kind === 'cat')
    expect(Object.keys(CAT_DUOTONE)).toEqual(catKeys)
    // routine처럼 안 칸이 없는 아이콘도 있어 두 겹이 다 있는 아이콘으로 색 규칙만 본다
    const twoTone = catKeys.find((key) => PIXEL_ICONS[key].fill)
    for (const key of catKeys) {
      const base = indexCss.match(new RegExp(`\\.cat-${key}\\s*\\{\\s*--cat:\\s*(#[0-9A-Fa-f]{6});`))
      expect(base, key).not.toBeNull()
      const { container, unmount } = render(<PixelIcon name={twoTone} cat={base[1]} />)
      expect(fills(container).map(resolveSrgbMix), key).toEqual([CAT_DUOTONE[key].line, CAT_DUOTONE[key].fill])
      unmount()
    }
  })

  it('cat 아이콘에 cat이 없으면 console.error', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PixelIcon name="work" />)
    expect(err).toHaveBeenCalled()
  })

  it('gold 아이콘은 #7A4A0A·#F5C842 고정, 다크에서도 같다', () => {
    document.documentElement.setAttribute('data-theme', 'dark')
    try {
      const { container } = render(<PixelIcon name="coin" />)
      expect(fills(container)).toEqual(['#7A4A0A', '#F5C842'])
    } finally {
      document.documentElement.removeAttribute('data-theme')
    }
  })

  it.each(['nope', 'toString'])('없는 아이콘 "%s"는 throw', (name) => {
    expect(() => render(<PixelIcon name={name} />)).toThrow(`PixelIcon: unknown icon "${name}"`)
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
