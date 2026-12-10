import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import { TASK_CATEGORIES } from '../constants/categories'
import { contrastRatio } from '../utils/contrast'
import { highlightColor } from '../utils/dumpItems'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const stylesheet = postcss.parse(css)
const SKINS = ['default', 'ocean', 'lavender', 'sprout', 'galaxy', 'rose', 'wood', 'candy']

function declarationsFor(selector) {
  let declarations
  stylesheet.walkRules((rule) => {
    const conditional = rule.parent?.type === 'atrule' && ['media', 'container'].includes(rule.parent.name)
    if (!conditional && rule.selectors.includes(selector)) {
      declarations = Object.fromEntries(rule.nodes.filter((node) => node.type === 'decl').map(({ prop, value }) => [prop, value]))
    }
  })
  expect(declarations, `${selector} 규칙`).toBeTruthy()
  return declarations
}

// tokens.test.js resolvePalette와 같은 규칙: 루트 속성 선택자만 보고 특이도 → 나중 순서로 이긴 값을 var()까지 따라간다
function palette({ background, theme, contrast }) {
  const attributes = {}
  if (background !== 'default') attributes['data-skin-bg'] = background
  if (theme === 'dark') attributes['data-theme'] = 'dark'
  if (contrast === 'high') attributes['data-contrast'] = 'high'
  const matchesRoot = (selector) => !selector.replace(/:root/g, '').replace(/\[[^\]]+\]/g, '').trim()
    && [...selector.matchAll(/\[([a-z0-9-]+)(?:="([^"]+)")?\]/gi)]
      .every(([, name, value]) => name in attributes && (value === undefined || attributes[name] === value))
  const winners = new Map()
  let order = 0
  stylesheet.walkRules((rule) => {
    order += 1
    for (const selector of rule.selectors.filter(matchesRoot)) {
      const specificity = (selector.match(/:root|\[[^\]]+\]/g) || []).length
      for (const decl of rule.nodes.filter((node) => node.type === 'decl' && node.prop.startsWith('--'))) {
        const current = winners.get(decl.prop)
        if (!current || specificity > current.specificity || (specificity === current.specificity && order >= current.order)) {
          winners.set(decl.prop, { value: decl.value, specificity, order })
        }
      }
    }
  })
  const resolve = (name) => {
    const entry = winners.get(`--${name}`)
    expect(entry, `--${name} ${JSON.stringify(attributes)}`).toBeTruthy()
    const variable = /^var\(--([a-z0-9-]+)\)$/.exec(entry.value)
    return variable ? resolve(variable[1]) : entry.value.toUpperCase()
  }
  return resolve
}

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
// CSS color-mix(in srgb, a t, transparent)을 바탕 위에 얹은 색
function tint(color, background, t) {
  const [a, b] = [channels(color), channels(background)]
  return `#${a.map((v, i) => Math.round(v * t + b[i] * (1 - t)).toString(16).padStart(2, '0')).join('')}`
}

function tintPercent(selector) {
  const match = /^color-mix\(in srgb, var\(--c\) (\d+)%, transparent\)$/.exec(declarationsFor(selector).background)
  expect(match, selector).toBeTruthy()
  return Number(match[1]) / 100
}

const SEL_TEXT = '.dump-it.is-sel :is(.dump-el, .dump-help, .dump-unit, .dump-moved)'

describe('브레인덤프 결과 조작 자리', () => {
  it('항목으로는_줄_높이만큼_28px_누르는_자리(U38)', () => {
    expect(declarationsFor('.dump-rescue')['min-height']).toBe('20px')
    expect(declarationsFor('.dump-rescue').position).toBe('relative')
    expect(declarationsFor('.dump-rescue::before')).toMatchObject({ position: 'absolute', inset: '-4px -3px' })
  })

  it('붙은_원문_판은_머리줄_아래·만들기_줄_위까지만_자라고_안에서_스크롤', () => {
    expect(declarationsFor('.dump-ocol')).toMatchObject({
      position: 'sticky', top: '96px', 'max-height': 'calc(100dvh - 184px)', 'overflow-y': 'auto',
    })
  })

  it('초점이_머리줄·만들기_줄_밑에_숨지_않는다', () => {
    expect(declarationsFor('.dump-result :is(.dump-it, button, input, select, textarea)')['scroll-margin']).toBe('96px 0 88px')
  })

  it('원문_판과_남긴_글은_한글을_낱자에서_끊지_않는다', () => {
    for (const selector of ['.dump-orig', '.dump-keep']) {
      expect(declarationsFor(selector)).toMatchObject({ 'word-break': 'keep-all', 'overflow-wrap': 'anywhere' })
    }
  })

  it('둘_다_접힌_행의_요약은_제목_옆에_안_들어가면_아래_줄로_내린다', () => {
    expect(declarationsFor('.dump-blm')['flex-wrap']).toBe('wrap')
    expect(declarationsFor('.dump-blm .dump-meta')).toMatchObject({ flex: '1 1 auto', 'min-width': '0' })
  })
})

describe('브레인덤프 만들기 줄', () => {
  it('오류 줄이 생기면 띠가 자라고, 좁은 줄에서는 오류가 한 줄을 다 쓴다', () => {
    const bar = declarationsFor('.dump-mkbar')
    expect(bar['min-height']).toBe('72px')
    expect(bar.height).toBeUndefined()
    expect(bar['container-type']).toBe('inline-size')
    expect(declarationsFor('.dump-mkbar-in')['flex-wrap']).toBe('wrap')

    const narrow = []
    stylesheet.walkAtRules('container', (atRule) => {
      if (atRule.params !== '(max-width: 460px)') return
      atRule.walkRules('.dump-mkerr', (rule) => rule.walkDecls('flex-basis', (decl) => narrow.push(decl.value)))
    })
    expect(narrow).toEqual(['100%'])
  })
})

describe('브레인덤프 근거 강조(.dump-hl)', () => {
  it('원문 판(카드) 위 강조 바탕에서 본문 글자가 8개 테마 × 라이트·다크 × 고대비에서 4.5:1 이상', () => {
    expect(declarationsFor('.dump-orig').background).toBe('var(--card)')
    expect(declarationsFor('.dump-orig').color).toBeUndefined()
    const light = tintPercent('.dump-hl')
    const dark = tintPercent('[data-theme="dark"] .dump-hl')
    const high = tintPercent(':root[data-contrast="high"] .dump-hl')
    expect([light, dark, high]).toEqual([0.26, 0.24, 0.22])
    const failures = []
    for (const background of SKINS) {
      for (const theme of ['light', 'dark']) {
        for (const contrast of ['normal', 'high']) {
          const resolve = palette({ background, theme, contrast })
          // 고대비 규칙(:root[data-contrast] .dump-hl)이 다크 규칙보다 특이도가 높아 다크 고대비도 22%다
          const percent = contrast === 'high' ? high : theme === 'dark' ? dark : light
          for (const category of TASK_CATEGORIES) {
            const mark = tint(highlightColor(category.value, theme === 'dark'), resolve('card'), percent)
            const ratio = contrastRatio(resolve('fg'), mark)
            if (ratio < 4.5) failures.push(`${background}/${theme}/${contrast}/${category.value} fg ${ratio.toFixed(2)}`)
          }
        }
      }
    }
    expect(failures).toEqual([])
  })
})

describe('브레인덤프 펼친 행(U37)', () => {
  it('펼친 행 안의 칸 이름·도움말·단위·바꾼 알림은 본문색이다', () => {
    expect(declarationsFor(SEL_TEXT).color).toBe('var(--fg)')
  })

  it('카테고리색 바탕 위 글자·오류 글자가 8개 테마 × 라이트·다크 × 고대비에서 4.5:1 이상', () => {
    const textToken = /^var\(--([a-z0-9-]+)\)$/.exec(declarationsFor(SEL_TEXT).color)[1]
    const errorToken = /^var\(--([a-z0-9-]+)\)$/.exec(declarationsFor('.dump-err').color)[1]
    const light = tintPercent('.dump-it.is-sel')
    const dark = tintPercent('[data-theme="dark"] .dump-it.is-sel')
    expect([light, dark]).toEqual([0.13, 0.11])
    const failures = []
    for (const background of SKINS) {
      for (const theme of ['light', 'dark']) {
        for (const contrast of ['normal', 'high']) {
          const resolve = palette({ background, theme, contrast })
          for (const category of TASK_CATEGORIES) {
            const row = tint(highlightColor(category.value, theme === 'dark'), resolve('bg'), theme === 'dark' ? dark : light)
            for (const token of [textToken, errorToken]) {
              const ratio = contrastRatio(resolve(token), row)
              if (ratio < 4.5) failures.push(`${background}/${theme}/${contrast}/${category.value} ${token} ${ratio.toFixed(2)}`)
            }
          }
        }
      }
    }
    expect(failures).toEqual([])
  })
})
