import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LOGOS } from './logo.generated'
import webText from './logo.generated.js?raw'
import mobileText from '../../../../mobile/src/assets/pixel/logo.generated.ts?raw'

function objectText(text, name) {
  const match = text.replace(/\r\n/g, '\n').match(new RegExp(`export const ${name}[^=]*= (\\{\\n[\\s\\S]*?\\n\\})`))
  return match ? match[1] : null
}

const brandSvg = (file) =>
  readFileSync(resolve(process.cwd(), 'public/brand', file), 'utf8').replace(/\r\n/g, '\n')

describe('LOGOS 생성 데이터', () => {
  it('글자 로고는 85×29, 행성 로고는 112×84 격자다', () => {
    expect(Object.keys(LOGOS)).toEqual(['text', 'planet'])
    expect([LOGOS.text.w, LOGOS.text.h]).toEqual([85, 29])
    expect([LOGOS.planet.w, LOGOS.planet.h]).toEqual([112, 84])
  })

  it('모든 경로는 격자 안 정수 좌표의 행 단위 런이다', () => {
    for (const [variant, { w, h, layers }] of Object.entries(LOGOS)) {
      for (const { color, d } of layers) {
        expect(color, variant).toMatch(/^#[0-9A-F]{6}$/)
        expect(d, variant).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/)
        for (const [, x, y, runW, back] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
          expect(back, variant).toBe(runW)
          expect(Number(runW), variant).toBeGreaterThan(0)
          expect(Number(x) + Number(runW), variant).toBeLessThanOrEqual(w)
          expect(Number(y), variant).toBeLessThan(h)
        }
      }
    }
  })

  it('글자 로고는 그림자·테두리·채움·하이라이트 순서의 시안 색이다', () => {
    expect(LOGOS.text.layers.map((layer) => layer.color)).toEqual(['#CF3B21', '#BB0A03', '#FEEAA7', '#FFF8DC'])
  })

  it.each([
    ['text', 'dumpit-logo-pixel.svg'],
    ['planet', 'dumpit-planet-logo-pixel.svg'],
  ])('public/brand SVG는 %s 데이터와 같은 그림이다', (variant, file) => {
    const { w, h, layers } = LOGOS[variant]
    const paths = layers.map(({ color, d }) => `<path fill="${color}" d="${d}"/>`).join('')
    expect(brandSvg(file)).toBe(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${paths}</svg>`,
    )
  })

  it('모바일 생성 파일의 LOGOS가 웹과 같다', () => {
    const web = objectText(webText, 'LOGOS')
    expect(web).not.toBeNull()
    expect(objectText(mobileText, 'LOGOS')).toBe(web)
  })
})
