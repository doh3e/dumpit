import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

const stylesheet = postcss.parse(readFileSync(new URL('../../index.css', import.meta.url), 'utf8'))
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const inMedia = (rule) => rule.parent?.type === 'atrule' && rule.parent.name === 'media'

function rulesFor(selector, { media = null } = {}) {
  const rules = []
  stylesheet.walkRules((rule) => {
    if (!rule.selectors.includes(selector)) return
    if (media ? inMedia(rule) && rule.parent.params === media : !inMedia(rule)) rules.push(rule)
  })
  return rules
}

function declarationsFor(selector, options) {
  const rules = rulesFor(selector, options)
  expect(rules.length, `${selector} 규칙`).toBeGreaterThan(0)
  return Object.assign({}, ...rules.map((rule) => Object.fromEntries(
    rule.nodes.filter((node) => node.type === 'decl').map(({ prop, value }) => [prop, value]),
  )))
}

describe('히어로·되돌리기 알림·코인 튀김 스타일', () => {
  it('히어로 상자는 2열 격자와 시안 여백을 쓴다', () => {
    expect(declarationsFor('.hero-box')).toMatchObject({
      display: 'grid',
      'grid-template-columns': 'minmax(0, 1fr) auto',
      'column-gap': '28px',
      padding: '22px 26px 22px 24px',
    })
  })

  it('되돌리기 알림은 아래 가운데 고정, 본문색 바탕에 바탕색 글자', () => {
    expect(declarationsFor('.undo-toast')).toMatchObject({
      position: 'fixed',
      bottom: '14px',
      left: '50%',
      background: 'var(--fg)',
      color: 'var(--bg)',
      'font-size': '.8125rem',
      padding: '8px 14px',
      gap: '14px',
    })
    expect(declarationsFor('.undo-toast button')).toMatchObject({
      color: 'inherit',
      'font-weight': '700',
      'text-decoration': 'underline',
      'text-underline-offset': '3px',
    })
  })

  it('코인 튀김은 1.1초에 28px 떠오르며 사라지고 reduced motion에서는 멈춘다', () => {
    const pop = declarationsFor('.coin-pop')
    expect(pop).toMatchObject({ position: 'fixed', 'pointer-events': 'none', 'font-size': '1.375rem' })
    expect(pop.animation).toMatch(/^coin-pop-up 1\.1s /)

    let to
    stylesheet.walkAtRules('keyframes', (rule) => {
      if (rule.params === 'coin-pop-up') rule.walkRules('to', (r) => { to = r.toString() })
    })
    expect(to).toMatch(/opacity: 0/)
    expect(to).toMatch(/28px/)

    expect(declarationsFor('.coin-pop', { media: REDUCED_MOTION }).animation).toBe('none')
  })

  it('새 규칙에는 하드코딩 색이 없다', () => {
    for (const selector of ['.hero-box', '.hero-side', '.undo-toast', '.undo-toast button', '.coin-pop']) {
      for (const rule of rulesFor(selector)) expect(rule.toString(), selector).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    }
  })

  it('원형 궤도(OrbitProgress) 스타일은 남지 않는다', () => {
    expect(rulesFor('.orbit-sat')).toHaveLength(0)
    expect(rulesFor('.orbit-sat', { media: REDUCED_MOTION })).toHaveLength(0)
    let orbitKeyframes = 0
    stylesheet.walkAtRules('keyframes', (rule) => { if (rule.params === 'orbit') orbitKeyframes += 1 })
    expect(orbitKeyframes).toBe(0)
  })
})
