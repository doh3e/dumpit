import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from '../utils/contrast'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const stylesheet = postcss.parse(css)

function varsOf(selector) {
  const vars = {}
  stylesheet.walkRules((rule) => {
    if (!rule.selectors.includes(selector)) return
    rule.walkDecls(/^--land-/, ({ prop, value }) => { vars[prop] = value })
  })
  return vars
}

const land = varsOf('.landing')
const high = varsOf(':root[data-contrast="high"] .landing')
const resolve = (vars, value) => {
  const ref = /^var\((--[a-z-]+)\)$/.exec(value)
  return ref ? resolve(vars, vars[ref[1]]) : value
}

describe('랜딩 토큰', () => {
  it.each(['fg', 'sub', 'mute', 'big', 'gold', 'err'])('--land-%s는 밤하늘 바탕 위에서 4.5:1 이상이다', (name) => {
    expect(land[`--land-${name}`], name).toBeTruthy()
    expect(contrastRatio(land[`--land-${name}`], land['--land-bg'])).toBeGreaterThanOrEqual(4.5)
  })

  it('고대비에서 --land-mute는 7:1 이상이다', () => {
    const mute = resolve({ ...land, ...high }, high['--land-mute'])
    expect(contrastRatio(mute, land['--land-bg'])).toBeGreaterThanOrEqual(7)
  })

  it('버튼·점선·형광펜 색도 --land-* 토큰으로 정의한다', () => {
    for (const name of ['btn', 'btn-ink', 'btn-base', 'rule', 'hl']) expect(land[`--land-${name}`], name).toBeTruthy()
  })
})

describe('index.html', () => {
  it('랜딩 로고 preload가 없다', () => {
    expect(html).not.toContain('logo.webp')
    expect(html).not.toMatch(/rel="preload"\s+as="image"/)
  })
})
