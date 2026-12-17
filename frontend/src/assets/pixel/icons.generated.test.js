import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../../constants/categories'
import { PIXEL_ART, PIXEL_GRID, PIXEL_ICONS } from './icons.generated'
import webText from './icons.generated.js?raw'
import mobileText from '../../../../mobile/src/assets/pixel/icons.generated.ts?raw'

const KEYS = (
  'work study appointment chore routine health hobby other energy energy-sm clock setting plus edit dump ' +
  'play pause stop calendar home idea user coin laptop android ' +
  'pin sparkle moon party scissors bulb chat clipboard menu download sprout target megaphone sun phone eye ' +
  'palette tomato expand collapse'
).split(' ')

// 고정색 아이콘은 테마와 무관한 [선, 채움] art 두 층이다.
const FIXED = {
  pin: ['#8E2A1F', '#E5675A'],
  moon: ['#6E5208', '#F3D36B'],
  party: ['#7A3A12', '#F29B54'],
  scissors: ['#6A7F95', '#D9E2EA'],
  bulb: ['#7A4A0A', '#FBE38E'],
  chat: ['#2F4A66', '#D6E6F5'],
  clipboard: ['#5A3A1E', '#E8C99A'],
  sprout: ['#3E5F2E', '#8FC46A'],
  target: ['#9E2F24', '#F6C7BF'],
  megaphone: ['#8E2A1F', '#E97C5A'],
  sun: ['#A0520F', '#F7B733'],
  phone: ['#2E3A48', '#A9C0D3'],
  eye: ['#2F4A66', '#FFFFFF'],
}

function objectText(text, name) {
  const match = text.replace(/\r\n/g, '\n').match(new RegExp(`export const ${name}[^=]*= (\\{\\n[\\s\\S]*?\\n\\})`))
  return match ? match[1] : null
}

describe('PIXEL_ICONS 생성 데이터', () => {
  it('확정 키 45개를 정해진 순서로 담는다', () => {
    expect(PIXEL_GRID).toBe(24)
    expect(Object.keys(PIXEL_ICONS)).toEqual(KEYS)
  })

  it('모든 경로는 0~칸 수(기본 24) 정수 좌표의 행 단위 런이다', () => {
    for (const [key, icon] of Object.entries(PIXEL_ICONS)) {
      expect(['cat', 'gold', 'warn', 'mono', 'art'], key).toContain(icon.kind)
      const grid = icon.grid ?? PIXEL_GRID
      const paths = icon.kind === 'art' ? icon.layers.map((layer) => layer.d) : [icon.line, icon.fill]
      for (const d of paths) {
        if (d === null) continue
        expect(d, key).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/)
        for (const [, x, y, w, back] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
          expect(back, key).toBe(w)
          expect(Number(w), key).toBeGreaterThan(0)
          expect(Number(x) + Number(w), key).toBeLessThanOrEqual(grid)
          expect(Number(y), key).toBeLessThan(grid)
        }
      }
    }
  })

  it('energy-sm만 16칸 gold이고 나머지 아이콘은 grid 없이 24칸이다', () => {
    expect(PIXEL_ICONS['energy-sm']).toMatchObject({ kind: 'gold', grid: 16, line: expect.stringMatching(/^M/), fill: expect.stringMatching(/^M/) })
    const gridded = Object.keys(PIXEL_ICONS).filter((key) => 'grid' in PIXEL_ICONS[key])
    expect(gridded).toEqual(['energy-sm'])
  })

  it('mono 아이콘은 한 겹이다', () => {
    for (const [key, icon] of Object.entries(PIXEL_ICONS)) {
      if (icon.kind === 'mono') expect(icon.fill, key).toBeNull()
    }
  })

  it('시계는 warn 2색, 달력은 원본 색 그대로의 art 층이다', () => {
    expect(PIXEL_ICONS.clock.kind).toBe('warn')
    expect(PIXEL_ICONS.clock.fill).toMatch(/^M/)
    const { kind, layers } = PIXEL_ICONS.calendar
    expect(kind).toBe('art')
    expect(layers.length).toBeGreaterThan(1)
    for (const layer of layers) expect(layer.color).toMatch(/^#[0-9A-F]{6}$/i)
    expect(layers.map((layer) => layer.color)).toContain('#FDF8EE')
  })

  it.each(Object.entries(FIXED))('고정색 %s는 [선, 채움] art 두 층이다', (key, colors) => {
    const icon = PIXEL_ICONS[key]
    expect(icon.kind).toBe('art')
    expect(icon.layers.map((layer) => layer.color)).toEqual(colors)
    for (const layer of icon.layers) expect(layer.d).toMatch(/^M/)
  })

  it('새 키의 종류: sparkle은 gold, menu·download·expand·collapse는 mono, palette·tomato는 art', () => {
    expect(PIXEL_ICONS.sparkle.kind).toBe('gold')
    for (const key of ['menu', 'download', 'expand', 'collapse']) expect(PIXEL_ICONS[key].kind, key).toBe('mono')
    expect(PIXEL_ICONS.palette.layers.map((layer) => layer.color)).toContain('#FFFFFF')
    expect(new Set(PIXEL_ICONS.tomato.layers.map((layer) => layer.color)).size).toBeGreaterThanOrEqual(6)
  })

  it('cat 아이콘 8개가 카테고리 상수의 아이콘 키와 같다', () => {
    const catKeys = Object.keys(PIXEL_ICONS).filter((key) => PIXEL_ICONS[key].kind === 'cat')
    expect(catKeys).toEqual(CATEGORIES.map((category) => category.icon))
  })

  it.each(['PIXEL_ICONS', 'CAT_DUOTONE', 'PIXEL_ART'])('모바일 생성 파일의 %s가 웹과 같다', (name) => {
    const web = objectText(webText, name)
    expect(web).not.toBeNull()
    expect(objectText(mobileText, name)).toBe(web)
    expect(mobileText).toMatch(/export const PIXEL_GRID = 24\b/)
  })
})

describe('PIXEL_ART 생성 데이터', () => {
  it('완주 그림 finish 하나만 32칸으로 담고 24칸 아이콘 세트에는 넣지 않는다', () => {
    expect(Object.keys(PIXEL_ART)).toEqual(['finish'])
    expect(PIXEL_ART.finish.grid).toBe(32)
    expect(PIXEL_ICONS).not.toHaveProperty('finish')
  })

  it('층은 색마다 경로 하나이고 색은 6개 이상의 고정 hex다', () => {
    const colors = PIXEL_ART.finish.layers.map((layer) => layer.color)
    expect(new Set(colors).size).toBe(colors.length)
    expect(colors.length).toBeGreaterThanOrEqual(6)
    for (const color of colors) expect(color).toMatch(/^#[0-9A-F]{6}$/)
  })

  it('모든 경로는 0~32 정수 좌표의 행 단위 런이고 칸이 겹치지 않는다', () => {
    const { grid, layers } = PIXEL_ART.finish
    const seen = new Set()
    for (const { color, d } of layers) {
      expect(d, color).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/)
      for (const [, x, y, w, back] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
        expect(back, color).toBe(w)
        expect(Number(w), color).toBeGreaterThan(0)
        expect(Number(x) + Number(w), color).toBeLessThanOrEqual(grid)
        expect(Number(y), color).toBeLessThan(grid)
        for (let c = Number(x); c < Number(x) + Number(w); c += 1) {
          const cell = `${c},${y}`
          expect(seen.has(cell), cell).toBe(false)
          seen.add(cell)
        }
      }
    }
  })
})
