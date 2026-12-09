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

describe('체험판 색', () => {
  it.each([
    ['아직 안 간 단계 글자', 'sub', 'ink'],
    ['지난 단계 글자', 'gold', 'ink'],
    ['선택 단계 글자', 'btn-ink', 'big'],
    ['번호 칸 글자', 'big', 'hot'],
  ])('%s(--land-%s / --land-%s)는 4.5:1 이상이다', (_label, fg, bg) => {
    expect(contrastRatio(land[`--land-${fg}`], land[`--land-${bg}`])).toBeGreaterThanOrEqual(4.5)
  })

  it('번호 칸 깜빡임은 px- 이름 keyframes이고 reduced motion에서 멈춘다', () => {
    const names = []
    stylesheet.walkAtRules('keyframes', (rule) => { names.push(rule.params) })
    expect(names).toContain('px-hot-blink')
    let animation
    let stopped = false
    stylesheet.walkRules('.sbx-hot', (rule) => {
      const decl = rule.nodes.find((node) => node.type === 'decl' && node.prop === 'animation')
      if (!decl) return
      if (rule.parent.type === 'atrule' && rule.parent.params === '(prefers-reduced-motion: reduce)') stopped = decl.value === 'none'
      else animation = decl.value
    })
    expect(animation).toBe('px-hot-blink 1.4s steps(2) infinite')
    expect(stopped).toBe(true)
  })
})

describe('index.html', () => {
  it('랜딩 로고 preload가 없다', () => {
    expect(html).not.toContain('logo.webp')
    expect(html).not.toMatch(/rel="preload"\s+as="image"/)
  })
})
