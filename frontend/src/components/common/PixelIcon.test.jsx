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
  window.devicePixelRatio = 1
})

const fills = (c) => [...c.querySelectorAll('path')].map((p) => p.getAttribute('fill'))

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

function srgbMix(hexA, percent, hexB) {
  const [a, b] = [rgb(hexA), rgb(hexB)]
  const channels = a.map((c, i) => Math.round((c * percent + b[i] * (100 - percent)) / 100))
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

  it('cat 아이콘은 CAT_DUOTONE[키] 두 색으로 그린다', () => {
    const { container } = render(<PixelIcon name="work" cat="work" />)
    expect(fills(container)).toEqual(['#425970', '#BACBDD'])
  })

  it('모양은 name, 색은 cat 키를 따른다', () => {
    const { container } = render(<PixelIcon name="work" cat="health" />)
    expect(fills(container)).toEqual([CAT_DUOTONE.health.line, CAT_DUOTONE.health.fill])
  })

  it('CAT_DUOTONE은 index.css --cat에 62% #1A120C / 42% #FFFFFF를 섞은 색이다', () => {
    const catKeys = Object.keys(PIXEL_ICONS).filter((key) => PIXEL_ICONS[key].kind === 'cat')
    expect(Object.keys(CAT_DUOTONE)).toEqual(catKeys)
    for (const key of catKeys) {
      const base = indexCss.match(new RegExp(`\\.cat-${key}\\s*\\{\\s*--cat:\\s*(#[0-9A-Fa-f]{6});`))
      expect(base, key).not.toBeNull()
      expect(CAT_DUOTONE[key], key).toEqual({
        line: srgbMix(base[1], 62, '#1A120C'),
        fill: srgbMix(base[1], 42, '#FFFFFF'),
      })
    }
  })

  it.each([undefined, '#5B84AE', 'toString'])('cat 아이콘에 카테고리 키가 아닌 cat %s면 console.error 후 name 색으로 그린다', (cat) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = render(<PixelIcon name="work" cat={cat} />)
    expect(err).toHaveBeenCalled()
    expect(fills(container)).toEqual([CAT_DUOTONE.work.line, CAT_DUOTONE.work.fill])
  })

  it('tone="mono"는 선 한 겹만 currentColor로 그린다', () => {
    const { container, rerender } = render(<PixelIcon name="work" cat="work" />)
    expect(fills(container)).toEqual([CAT_DUOTONE.work.line, CAT_DUOTONE.work.fill])
    rerender(<PixelIcon name="work" cat="work" tone="mono" />)
    expect(fills(container)).toEqual(['currentColor'])
    expect(container.querySelector('path').getAttribute('d')).toBe(PIXEL_ICONS.work.line)
  })

  it('tone="mono"면 cat 없이도 console.error가 없다', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = render(<PixelIcon name="routine" tone="mono" />)
    expect(fills(container)).toEqual(['currentColor'])
    expect(err).not.toHaveBeenCalled()
  })

  it('art 아이콘에 tone="mono"를 주면 console.error 후 원래 색으로 그린다', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = render(<PixelIcon name="calendar" tone="mono" />)
    expect(err).toHaveBeenCalled()
    expect(fills(container)).toEqual(PIXEL_ICONS.calendar.layers.filter((l) => l.d).map((l) => l.color))
  })

  it('dpr 0.9에서 24px 아이콘은 24/0.9 CSS px로 그린다', () => {
    window.devicePixelRatio = 0.9
    const { container } = render(<PixelIcon name="plus" />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('width')).toBe(String(24 / 0.9))
    expect(svg.getAttribute('height')).toBe(String(24 / 0.9))
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24')
  })

  it('dpr 1.35에서 48px 아이콘은 물리 72px(72/1.35 CSS px)로 그리고 명목 크기 검사는 통과한다', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    window.devicePixelRatio = 1.35
    const { container } = render(<PixelIcon name="plus" size={48} />)
    expect(container.querySelector('svg').getAttribute('width')).toBe(String(72 / 1.35))
    expect(err).not.toHaveBeenCalled()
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

  it('16칸 energy-sm은 16칸 viewBox로 16·32에 그리고 크기 검사도 16칸 기준이다', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container, rerender } = render(<PixelIcon name="energy-sm" size={16} />)
    const svg = container.querySelector('svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 16 16')
    expect(svg.getAttribute('width')).toBe('16')
    expect(fills(container)).toEqual(['#7A4A0A', '#F5C842'])
    rerender(<PixelIcon name="energy-sm" size={32} />)
    expect(container.querySelector('svg').getAttribute('width')).toBe('32')
    rerender(<PixelIcon name="energy-sm" />)
    expect(container.querySelector('svg').getAttribute('width')).toBe('16')
    expect(err).not.toHaveBeenCalled()
    rerender(<PixelIcon name="energy-sm" size={24} />)
    expect(err).toHaveBeenCalledWith('PixelIcon: size must be a multiple of 16')
  })

  it('dpr 1.25에서 16px energy-sm은 물리 16px(16/1.25 CSS px)로 그린다', () => {
    window.devicePixelRatio = 1.25
    const { container } = render(<PixelIcon name="energy-sm" size={16} />)
    expect(container.querySelector('svg').getAttribute('width')).toBe(String(16 / 1.25))
  })

  it('없는 이름은 throw', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<PixelIcon name="nope" />)).toThrow()
  })
})
