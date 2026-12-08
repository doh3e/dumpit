import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import { contrastRatio, parseCssVars } from '../utils/contrast'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const blocks = parseCssVars(css)
const stylesheet = postcss.parse(css)
const root = blocks.get(':root')
const dark = blocks.get('[data-theme="dark"]')
const SKINS = ['ocean', 'lavender', 'sprout', 'galaxy', 'rose', 'wood', 'candy']
const TEXT_TOKENS = ['sub', 'accent-text', 'danger-text']

const THEMES = ['light', 'dark']
const CONTRASTS = ['normal', 'high']
const BACKGROUNDS = ['default', ...SKINS]
const CHROMES = ['default', ...SKINS]
const POMODOROS = ['default', ...SKINS]

function expectText(fg, bg, min, label) {
  expect(contrastRatio(fg, bg), `${label}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(min)
}

function declarationsFor(selector) {
  let declarations
  stylesheet.walkRules((rule) => {
    if (rule.selectors.includes(selector)) {
      declarations = Object.fromEntries(
        rule.nodes
          .filter((node) => node.type === 'decl')
          .map(({ prop, value }) => [prop, value]),
      )
    }
  })
  expect(declarations, `${selector} 규칙`).toBeTruthy()
  return declarations
}

function selectorMatchesRoot(selector, attributes) {
  const attributeMatches = [...selector.matchAll(/\[([a-z0-9-]+)(?:="([^"]+)")?\]/gi)]
  const remainder = selector
    .replace(/:root/g, '')
    .replace(/\[[^\]]+\]/g, '')
    .trim()
  if (remainder) return false
  return attributeMatches.every(([, name, value]) =>
    name in attributes && (value === undefined || attributes[name] === value)
  )
}

function resolvePalette({ background = 'default', chrome = 'default', pomodoro = 'default', theme = 'light', contrast = 'normal' }) {
  const attributes = {}
  if (background !== 'default') attributes['data-skin-bg'] = background
  if (chrome !== 'default') attributes['data-skin-chrome'] = chrome
  if (pomodoro !== 'default') attributes['data-skin-pomodoro'] = pomodoro
  if (theme === 'dark') attributes['data-theme'] = 'dark'
  if (contrast === 'high') attributes['data-contrast'] = 'high'

  const winners = new Map()
  let order = 0
  stylesheet.walkRules((rule) => {
    order += 1
    for (const selector of rule.selectors) {
      if (!selectorMatchesRoot(selector, attributes)) continue
      const specificity = (selector.match(/:root|\[[^\]]+\]/g) || []).length
      for (const declaration of rule.nodes.filter((node) => node.type === 'decl' && node.prop.startsWith('--'))) {
        const current = winners.get(declaration.prop)
        if (!current || specificity > current.specificity || (specificity === current.specificity && order >= current.order)) {
          winners.set(declaration.prop, { value: declaration.value, specificity, order })
        }
      }
    }
  })

  const resolve = (name, seen = new Set()) => {
    expect(seen.has(name), `${name} 순환 참조`).toBe(false)
    const entry = winners.get(`--${name}`)
    expect(entry, `--${name} 토큰 (${JSON.stringify(attributes)})`).toBeTruthy()
    const variable = /^var\(--([a-z0-9-]+)\)$/.exec(entry.value)
    return variable ? resolve(variable[1], new Set([...seen, name])) : entry.value.toUpperCase()
  }

  return { resolve }
}

describe('라이트 기본 팔레트', () => {
  it('글자 토큰이 bg·card 위에서 4.5:1 이상', () => {
    for (const t of TEXT_TOKENS) {
      expectText(root[t], root.bg, 4.5, t)
      expectText(root[t], root.card, 4.5, t)
    }
  })
  it('크림 글자가 채움 토큰 위에서 4.5:1 이상', () => {
    expectText(root['on-accent'], root['accent-fill'], 4.5, 'on-accent/accent-fill')
  })
  it('앰버·골드 채움 위 글자가 4.5:1 이상 (라이트·다크)', () => {
    expectText(root['on-warn'], root.warn, 4.5, 'on-warn/warn')
    expectText(root['on-warn'], root.starlight, 4.5, 'on-warn/starlight')
    expectText(dark['on-warn'], dark.warn, 4.5, 'dark on-warn/warn')
    expectText(dark['on-warn'], dark.starlight, 4.5, 'dark on-warn/starlight')
  })
  it('본문 색은 유지된다', () => {
    expect(root.fg).toBe('#33271E')
    expect(root.accent).toBe('#D95F52')
  })
})

describe('다크 기본 팔레트', () => {
  it('글자 토큰이 card 위에서 4.5:1 이상', () => {
    for (const t of TEXT_TOKENS) expectText(dark[t], dark.card, 4.5, `dark ${t}`)
    expectText(dark['on-accent'], dark['accent-fill'], 4.5, 'dark on-accent/accent-fill')
  })
})

describe('상점 스킨(라이트)', () => {
  for (const skin of SKINS) {
    it(`${skin}: 스킨 글자·채움 토큰과 기본 sub가 스킨 bg 위에서 4.5:1 이상`, () => {
      const s = blocks.get(`[data-skin-bg="${skin}"]`)
      expect(s, `[data-skin-bg="${skin}"] 블록`).toBeTruthy()
      expectText(s['accent-text'], s.bg, 4.5, `${skin} accent-text`)
      expectText(s['on-accent'], s['accent-fill'], 4.5, `${skin} on-accent/accent-fill`)
      expectText(root.sub, s.bg, 4.5, `${skin} sub`)
    })
  }
})

describe('고대비 모드', () => {
  it('라이트 고대비: 글자 7:1, 경계선 3:1', () => {
    const hc = blocks.get(':root[data-contrast="high"]')
    expect(hc).toBeTruthy()
    expectText(hc.fg, root.bg, 7, 'hc fg')
    expectText(hc.sub, root.bg, 7, 'hc sub')
    expectText(hc['accent-text'], root.bg, 7, 'hc accent-text')
    expectText(hc.line, root.bg, 3, 'hc line')
    expectText(root['on-accent'], hc['accent-fill'], 7, 'hc on-accent/accent-fill')
  })
  it('다크 고대비: 글자 7:1, 경계선 3:1', () => {
    const hc = blocks.get('[data-theme="dark"][data-contrast="high"]')
    expect(hc).toBeTruthy()
    expectText(hc.fg, dark.card, 7, 'hc dark fg')
    expectText(hc.sub, dark.card, 7, 'hc dark sub')
    expectText(hc.line, dark.card, 3, 'hc dark line')
  })
  it('다크 고대비 위험 글자는 다크 위험 글자와 같다', () => {
    for (const background of BACKGROUNDS) {
      const normal = resolvePalette({ background, theme: 'dark' }).resolve('danger-text')
      const high = resolvePalette({ background, theme: 'dark', contrast: 'high' }).resolve('danger-text')
      expect(high, `${background}/dark/high danger-text`).toBe(normal)
    }
  })
  it('다크 스킨 + 고대비: 스킨 블록이 덮은 edge를 되돌리는 블록이 있다', () => {
    const hc = blocks.get('[data-theme="dark"][data-contrast="high"]')
    const skinHc = blocks.get('[data-skin-bg][data-theme="dark"][data-contrast="high"]')
    expect(skinHc, '[data-skin-bg][data-theme="dark"][data-contrast="high"] 블록').toBeTruthy()
    expect(skinHc.edge).toBe(hc.edge)
  })
})

describe('한 테마 한 색', () => {
  it('보조색 토큰이 어디에도 선언·참조되지 않는다', () => {
    expect(css).not.toMatch(/--accent2/)
  })

  it('기본 테마 값이 설계 표와 같다', () => {
    expect(root['accent-fill']).toBe('#D13F30')
    expect(root['accent-text']).toBe('#B53528')
    expect(root['accent-soft']).toBe('#F8DFD6')
    expect(root['on-accent-soft']).toBe('#B53528')
    expect(dark['accent-fill']).toBe('#F09355')
    expect(dark['accent-text']).toBe('#F29F68')
    expect(dark['accent-soft']).toBe('#563C46')
  })

  it('옅은 바탕 위 글자와 진한 글자가 4.5:1 이상', () => {
    for (const background of BACKGROUNDS) {
      for (const theme of THEMES) {
        const { resolve } = resolvePalette({ background, theme })
        const context = `${background}/${theme}`
        expectText(resolve('on-accent-soft'), resolve('accent-soft'), 4.5, `${context} on-accent-soft/accent-soft`)
        expectText(resolve('accent-text'), resolve('accent-soft'), 4.5, `${context} accent-text/accent-soft`)
        expectText(resolve('accent-text'), resolve('card'), 4.5, `${context} accent-text/card`)
        expectText(resolve('accent-text'), resolve('bg'), 4.5, `${context} accent-text/bg`)
      }
    }
  })

  it('고대비: 옅은 바탕은 채움과 같다', () => {
    for (const background of BACKGROUNDS) {
      for (const theme of THEMES) {
        const { resolve } = resolvePalette({ background, theme, contrast: 'high' })
        const context = `${background}/${theme}`
        expect(resolve('accent-soft'), `${context} accent-soft`).toBe(resolve('accent-fill'))
        expect(resolve('on-accent-soft'), `${context} on-accent-soft`).toBe(resolve('on-accent'))
      }
    }
  })

  it('고대비: 대표색 글자·채움 7:1', () => {
    for (const background of BACKGROUNDS) {
      for (const theme of THEMES) {
        const { resolve } = resolvePalette({ background, theme, contrast: 'high' })
        const context = `${background}/${theme}/high`
        expectText(resolve('accent-text'), resolve('bg'), 7, `${context} accent-text/bg`)
        expectText(resolve('accent-text'), resolve('card'), 7, `${context} accent-text/card`)
        expectText(resolve('on-accent'), resolve('accent-fill'), 7, `${context} on-accent/accent-fill`)
      }
    }
  })

  it('고대비: 테두리는 테마 자기 색으로 3:1', () => {
    for (const theme of THEMES) {
      const defaultLine = resolvePalette({ theme, contrast: 'high' }).resolve('line')
      for (const background of BACKGROUNDS) {
        const { resolve } = resolvePalette({ background, theme, contrast: 'high' })
        const context = `${background}/${theme}/high`
        const line = resolve('line')
        for (const surface of ['bg', 'card', 'chip']) {
          expectText(line, resolve(surface), 3, `${context} line/${surface}`)
        }
        if (background !== 'default') {
          expect(['#9E8043', '#7A6FB0', defaultLine], `${context} line`).not.toContain(line)
        }
      }
    }
  })

  it('포커스 링(--accent-text)이 기본·스킨 bg·card 위에서 3:1 이상', () => {
    for (const background of BACKGROUNDS) {
      for (const theme of THEMES) {
        for (const contrast of CONTRASTS) {
          const { resolve } = resolvePalette({ background, theme, contrast })
          const context = `${background}/${theme}/${contrast}`
          expectText(resolve('accent-text'), resolve('bg'), 3, `${context} ring/bg`)
          expectText(resolve('accent-text'), resolve('card'), 3, `${context} ring/card`)
        }
      }
    }
  })

  it('뽀모도로: 집중·휴식 글자 4.5:1, 휴식 = 같은 테마 옅은 바탕', () => {
    for (const pomodoro of POMODOROS) {
      for (const theme of THEMES) {
        const { resolve } = resolvePalette({ background: pomodoro, pomodoro, theme })
        const context = `${pomodoro}/${theme}`
        expectText(resolve('on-pomo-focus'), resolve('pomo-focus'), 4.5, `${context} focus`)
        expectText(resolve('on-pomo-break'), resolve('pomo-break'), 4.5, `${context} break`)
        expect(resolve('pomo-focus'), `${context} pomo-focus`).toBe(resolve('accent-fill'))
        expect(resolve('on-pomo-focus'), `${context} on-pomo-focus`).toBe(resolve('on-accent'))
        expect(resolve('pomo-break'), `${context} pomo-break`).toBe(resolve('accent-soft'))
        expect(resolve('on-pomo-break'), `${context} on-pomo-break`).toBe(resolve('accent-text'))
        expect(resolve('pomo-break-line'), `${context} pomo-break-line`).toBe(resolve('accent-text'))
      }
    }
  })

  it('뽀모도로 스킨이 없으면 현재 테마 색을 따른다', () => {
    for (const background of BACKGROUNDS) {
      for (const theme of THEMES) {
        for (const contrast of CONTRASTS) {
          const { resolve } = resolvePalette({ background, theme, contrast })
          const context = `${background}/${theme}/${contrast}`
          expect(resolve('pomo-focus'), `${context} pomo-focus`).toBe(resolve('accent-fill'))
          expect(resolve('on-pomo-focus'), `${context} on-pomo-focus`).toBe(resolve('on-accent'))
          expect(resolve('pomo-break'), `${context} pomo-break`).toBe(resolve('accent-soft'))
          expect(resolve('on-pomo-break'), `${context} on-pomo-break`).toBe(resolve('on-accent-soft'))
          expect(resolve('pomo-break-line'), `${context} pomo-break-line`).toBe(resolve('accent-text'))
          expectText(resolve('on-pomo-break'), resolve('pomo-break'), 4.5, `${context} break`)
          expectText(resolve('pomo-break-line'), resolve('card'), 3, `${context} break-line/card`)
        }
      }
    }
  })
})

describe('실제 cascade 기반 버튼·마감 대비', () => {
  it('8 BG × 8 CHROME × light/dark × normal/high에서 크롬 글자가 4.5:1 이상', () => {
    const failures = []
    for (const background of BACKGROUNDS) {
      for (const chrome of CHROMES) {
        for (const theme of THEMES) {
          for (const contrast of CONTRASTS) {
            const { resolve } = resolvePalette({ background, chrome, theme, contrast })
            for (const foreground of ['fg', 'sub']) {
              const ratio = contrastRatio(resolve(foreground), resolve('chrome-bg'))
              if (ratio < 4.5) {
                failures.push(`${background}/${chrome}/${theme}/${contrast} ${foreground}=${ratio.toFixed(6)}`)
              }
            }
          }
        }
      }
    }

    expect(failures).toEqual([])
  })

  it('중립 버튼 resting/hover/active/focus 글자가 기본·스킨 표면에서 4.5:1 이상', () => {
    const hover = declarationsFor(
      '.btn-refined:not(.btn-refined-primary):not(.btn-refined-danger):not(.btn-refined-selected):not(:disabled):hover',
    )
    const active = declarationsFor(
      '.btn-refined:not(.btn-refined-primary):not(.btn-refined-danger):not(.btn-refined-selected):not(:disabled):active',
    )
    const interactiveForeground = hover.color === 'var(--fg)' && active.color === 'var(--fg)'
      ? 'fg'
      : 'sub'

    for (const background of BACKGROUNDS) {
      for (const theme of THEMES) {
        for (const contrast of CONTRASTS) {
          const { resolve } = resolvePalette({ background, theme, contrast })
          const context = `${background}/${theme}/${contrast}`
          expectText(resolve('sub'), resolve('card'), 4.5, `${context} resting`)
          expectText(resolve(interactiveForeground), resolve('chip'), 4.5, `${context} hover`)
          expectText(resolve(interactiveForeground), resolve('chip'), 4.5, `${context} active`)
          expectText(resolve('sub'), resolve('card'), 4.5, `${context} focus`)
        }
      }
    }
  })

  it('마감 글자가 실제 bg/card/chip 표면에서 4.5:1 이상', () => {
    for (const background of BACKGROUNDS) {
      for (const theme of THEMES) {
        for (const contrast of CONTRASTS) {
          const { resolve } = resolvePalette({ background, theme, contrast })
          for (const surface of ['bg', 'card', 'chip']) {
            expectText(
              resolve('warn-text'),
              resolve(surface),
              4.5,
              `${background}/${theme}/${contrast} warn-text/${surface}`,
            )
          }
        }
      }
    }
  })

  it('위험 글자가 실제 bg/card/chip 표면에서 4.5:1 이상, 라이트 고대비 bg/card는 7:1 이상', () => {
    const failures = []
    for (const background of BACKGROUNDS) {
      for (const theme of THEMES) {
        for (const contrast of CONTRASTS) {
          const { resolve } = resolvePalette({ background, theme, contrast })
          for (const surface of ['bg', 'card', 'chip']) {
            const min = theme === 'light' && contrast === 'high' && surface !== 'chip' ? 7 : 4.5
            const ratio = contrastRatio(resolve('danger-text'), resolve(surface))
            if (ratio < min) {
              failures.push(`${background}/${theme}/${contrast} danger-text/${surface}=${ratio.toFixed(2)} < ${min}`)
            }
          }
        }
      }
    }

    expect(failures).toEqual([])
  })

  it('위험 글자 값이 설계 표와 같다', () => {
    expect(root['danger-text']).toBe('#9E3E32')
    expect(dark['danger-text']).toBe('#EA9585')
    expect(blocks.get(':root[data-contrast="high"]')['danger-text']).toBe('#803229')
  })
})

describe('독립 뽀모도로 채움 전경', () => {
  it('일반 on-accent를 바꾸지 않고 POMO 스킨마다 전용 전경을 선언한다', () => {
    expect(root['on-accent']).toBe('#FFFBF0')
    expect(dark['on-accent']).toBe('#241E14')
    for (const pomodoro of SKINS) {
      const light = declarationsFor(`[data-skin-pomodoro="${pomodoro}"]`)
      const darkPomo = declarationsFor(`[data-skin-pomodoro="${pomodoro}"][data-theme="dark"]`)
      expect(light['--on-pomo-focus']).toBeTruthy()
      expect(light['--on-pomo-break']).toBeTruthy()
      expect(darkPomo['--on-pomo-focus']).toBeTruthy()
      expect(darkPomo['--on-pomo-break']).toBeTruthy()
      expect(light['--pomo-break-line']).toBe(light['--on-pomo-break'])
      expect(darkPomo['--pomo-break-line']).toBe(darkPomo['--on-pomo-break'])
      expect(light['--on-accent']).toBeUndefined()
      expect(darkPomo['--on-accent']).toBeUndefined()
    }
  })

  it('8 BG × 8 POMO × light/dark × normal/high에서 채움과 전경이 4.5:1 이상', () => {
    for (const background of BACKGROUNDS) {
      for (const pomodoro of POMODOROS) {
        for (const theme of THEMES) {
          for (const contrast of CONTRASTS) {
            const { resolve } = resolvePalette({ background, pomodoro, theme, contrast })
            const context = `${background}/${pomodoro}/${theme}/${contrast}`
            expectText(resolve('on-pomo-focus'), resolve('pomo-focus'), 4.5, `${context} focus`)
            expectText(resolve('on-pomo-break'), resolve('pomo-break'), 4.5, `${context} break`)
            expectText(resolve('pomo-break-line'), resolve('card'), 3, `${context} break-line/card`)
          }
        }
      }
    }
  })
})

describe('스킨 + 고대비(라이트)', () => {
  for (const skin of SKINS) {
    it(`${skin}: 스킨 고대비 글자 7:1, 채움 위 크림 7:1`, () => {
      const s = blocks.get(`[data-skin-bg="${skin}"]`)
      const hc = blocks.get(`[data-skin-bg="${skin}"][data-contrast="high"]`)
      expect(hc, `[data-skin-bg="${skin}"][data-contrast="high"] 블록`).toBeTruthy()
      expectText(hc['accent-text'], s.bg, 7, `${skin} hc accent-text`)
      expectText(s['on-accent'], hc['accent-fill'], 7, `${skin} hc on-accent/accent-fill`)
    })
  }
})
