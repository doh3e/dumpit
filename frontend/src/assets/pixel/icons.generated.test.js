import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../../constants/categories'
import { PIXEL_GRID, PIXEL_ICONS } from './icons.generated'
import webText from './icons.generated.js?raw'
import mobileText from '../../../../mobile/src/assets/pixel/icons.generated.ts?raw'

const KEYS = (
  'work study appointment chore routine health hobby other energy clock setting plus edit dump ' +
  'play pause stop calendar home idea user coin laptop android'
).split(' ')

function objectText(text, name) {
  const match = text.replace(/\r\n/g, '\n').match(new RegExp(`export const ${name}[^=]*= (\\{\\n[\\s\\S]*?\\n\\})`))
  return match ? match[1] : null
}

describe('PIXEL_ICONS 생성 데이터', () => {
  it('확정 키 25개를 정해진 순서로 담는다', () => {
    expect(PIXEL_GRID).toBe(24)
    expect(Object.keys(PIXEL_ICONS)).toEqual(KEYS)
  })

  it('모든 경로는 0~24 정수 좌표의 행 단위 런이다', () => {
    for (const [key, icon] of Object.entries(PIXEL_ICONS)) {
      expect(['cat', 'gold', 'warn', 'mono', 'art'], key).toContain(icon.kind)
      const paths = icon.kind === 'art' ? icon.layers.map((layer) => layer.d) : [icon.line, icon.fill]
      for (const d of paths) {
        if (d === null) continue
        expect(d, key).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/)
        for (const [, x, y, w, back] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
          expect(back, key).toBe(w)
          expect(Number(w), key).toBeGreaterThan(0)
          expect(Number(x) + Number(w), key).toBeLessThanOrEqual(PIXEL_GRID)
          expect(Number(y), key).toBeLessThan(PIXEL_GRID)
        }
      }
    }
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

  it('cat 아이콘 8개가 카테고리 상수의 아이콘 키와 같다', () => {
    const catKeys = Object.keys(PIXEL_ICONS).filter((key) => PIXEL_ICONS[key].kind === 'cat')
    expect(catKeys).toEqual(CATEGORIES.map((category) => category.icon))
  })

  it.each(['PIXEL_ICONS', 'CAT_DUOTONE'])('모바일 생성 파일의 %s가 웹과 같다', (name) => {
    const web = objectText(webText, name)
    expect(web).not.toBeNull()
    expect(objectText(mobileText, name)).toBe(web)
    expect(mobileText).toMatch(/export const PIXEL_GRID = 24\b/)
  })
})
