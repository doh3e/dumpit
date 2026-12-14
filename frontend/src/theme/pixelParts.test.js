import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import { contrastRatio, parseCssVars } from '../utils/contrast'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const blocks = parseCssVars(css)
const stylesheet = postcss.parse(css)
const SKINS = ['ocean', 'lavender', 'sprout', 'galaxy', 'rose', 'wood', 'candy']
const STEP = (c) => `0 -2px 0 0 ${c}, 0 2px 0 0 ${c}, -2px 0 0 0 ${c}, 2px 0 0 0 ${c}`
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

const inMedia = (rule) => rule.parent?.type === 'atrule' && rule.parent.name === 'media'

function declarationsOf(rule) {
  return Object.fromEntries(
    rule.nodes.filter((node) => node.type === 'decl').map(({ prop, value }) => [prop, value]),
  )
}

function declarationsFor(selector) {
  const rules = []
  stylesheet.walkRules((rule) => {
    if (!inMedia(rule) && rule.selectors.includes(selector)) rules.push(rule)
  })
  expect(rules.length, `${selector} 규칙`).toBeGreaterThan(0)
  return Object.assign({}, ...rules.map(declarationsOf))
}

function pxRules() {
  const rules = []
  stylesheet.walkRules((rule) => {
    if (rule.selectors.some((selector) => selector.includes('.px-'))) rules.push(rule)
  })
  return rules
}

function hex(rgb) {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

function channels(value) {
  const h = value.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}

// tokens.test.js resolvePalette와 같은 규칙: 루트 속성 선택자만 보고, 특이도 → 나중 순서로 이긴 값을 var()까지 따라간다
function resolveToken(name, { background = 'default', theme = 'light', contrast = 'normal' }) {
  const attributes = {}
  if (background !== 'default') attributes['data-skin-bg'] = background
  if (theme === 'dark') attributes['data-theme'] = 'dark'
  if (contrast === 'high') attributes['data-contrast'] = 'high'
  const matchesRoot = (selector) =>
    !selector.replace(/:root/g, '').replace(/\[[^\]]+\]/g, '').trim() &&
    [...selector.matchAll(/\[([a-z0-9-]+)(?:="([^"]+)")?\]/gi)].every(([, attr, value]) =>
      attr in attributes && (value === undefined || attributes[attr] === value))

  let winner
  stylesheet.walkRules((rule) => {
    const declaration = rule.nodes.find((node) => node.type === 'decl' && node.prop === `--${name}`)
    if (!declaration) return
    for (const selector of rule.selectors.filter(matchesRoot)) {
      const specificity = (selector.match(/:root|\[[^\]]+\]/g) || []).length
      if (!winner || specificity >= winner.specificity) winner = { value: declaration.value, specificity }
    }
  })
  expect(winner, `--${name} ${JSON.stringify(attributes)}`).toBeTruthy()
  const reference = /^var\(--([a-z0-9-]+)\)$/.exec(winner.value)
  return reference ? resolveToken(reference[1], { background, theme, contrast }) : winner.value.toUpperCase()
}

const tokenOf = (value) => {
  const match = /^var\(--([a-z0-9-]+)\)$/.exec(value)
  expect(match, value).toBeTruthy()
  return match[1]
}

// CSS color-mix(in srgb, a t, b) — build_one_color.py mix와 같은 sRGB 선형 섞기
function mix(a, b, t) {
  const [A, B] = [channels(a), channels(b)]
  return hex(A.map((v, i) => v * t + B[i] * (1 - t)))
}

describe('도트 계단 테두리', () => {
  it('계단 테두리는 2px 네 방향 그림자다', () => {
    const frame = declarationsFor('.px-frame')
    expect(frame['--px-c']).toBe('var(--px-line)')
    expect(frame['box-shadow']).toBe(STEP('var(--px-c)'))
    expect(frame.margin, '.px-frame은 레이아웃을 바꾸지 않는다').toBeUndefined()
  })

  it('px- 계단은 모두 2px이다', () => {
    const offenders = pxRules()
      .flatMap((rule) => rule.nodes.filter((node) => node.type === 'decl' && node.prop === 'box-shadow'))
      .filter(({ value }) => /(^|[\s,-])3px\b/.test(value))
      .map((decl) => `${decl.parent.selector}: ${decl.value}`)
    expect(offenders).toEqual([])
    expect(declarationsFor('.px-check-lg')['box-shadow'].startsWith(STEP('var(--accent-fill)'))).toBe(true)
  })

  it('px- 규칙에는 둥근 모서리가 없다', () => {
    const offenders = pxRules()
      .filter((rule) => rule.nodes.some((node) => node.type === 'decl' && node.prop === 'border-radius'))
      .map((rule) => rule.selector)
    expect(offenders).toEqual([])
  })

  it('px- 규칙에는 하드코딩 색이 없다', () => {
    const offenders = pxRules()
      .flatMap((rule) => rule.nodes.filter((node) => node.type === 'decl'))
      .filter(({ value }) => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(value))
      .map((decl) => `${decl.parent.selector} ${decl.prop}: ${decl.value}`)
    expect(offenders).toEqual([])
  })
})

describe('계단 테두리·점선 토큰', () => {
  it('--px-line은 라이트 --edge, 다크 크림 50%, 다크 고대비 78%다', () => {
    expect(declarationsFor(':root')['--px-line']).toBe('var(--edge)')
    expect(declarationsFor('[data-theme="dark"]')['--px-line']).toBe(
      'color-mix(in srgb, #F2E9D8 50%, var(--card))',
    )
    expect(declarationsFor('[data-theme="dark"][data-contrast="high"]')['--px-line']).toBe(
      'color-mix(in srgb, #F2E9D8 78%, var(--card))',
    )
    expect(declarationsFor(':root')['--px-dot']).toBe('color-mix(in srgb, var(--line) 80%, var(--px-line))')
  })

  it('다크 계단 테두리는 8개 테마 카드 위에서 3:1 이상', () => {
    const cards = [
      blocks.get('[data-theme="dark"]').card,
      ...SKINS.map((skin) => blocks.get(`[data-skin-bg="${skin}"][data-theme="dark"]`).card),
    ]
    expect(cards).toEqual(['#2B2442', '#1E3240', '#32294E', '#26351F', '#201D3D', '#3A282E', '#2F2517', '#3A2230'])

    const parseMix = (value) => {
      const match = /^color-mix\(in srgb, (#[0-9A-F]{6}) (\d+)%, var\(--card\)\)$/i.exec(value)
      expect(match, value).toBeTruthy()
      return [match[1], Number(match[2]) / 100]
    }
    const modes = {
      normal: parseMix(declarationsFor('[data-theme="dark"]')['--px-line']),
      high: parseMix(declarationsFor('[data-theme="dark"][data-contrast="high"]')['--px-line']),
    }
    for (const [mode, [cream, t]] of Object.entries(modes)) {
      for (const card of cards) {
        const line = mix(cream, card, t)
        expect(contrastRatio(line, card), `${mode} ${line} on ${card}`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('㉮ 창 제목 띠 글자(--px-bar-fg)가 라이트·다크·고대비에서 --px-line 위 4.7:1 이상', () => {
    const lightBarFg = resolveToken('px-bar-fg', { theme: 'light', contrast: 'normal' })
    const lightLine = resolveToken('px-line', { theme: 'light', contrast: 'normal' })
    expect(contrastRatio(lightBarFg, lightLine)).toBeGreaterThanOrEqual(4.7)

    const lightHcBarFg = resolveToken('px-bar-fg', { theme: 'light', contrast: 'high' })
    const lightHcLine = resolveToken('px-line', { theme: 'light', contrast: 'high' })
    expect(contrastRatio(lightHcBarFg, lightHcLine)).toBeGreaterThanOrEqual(7)

    const darkCard = blocks.get('[data-theme="dark"]').card
    const darkLine = mix('#F2E9D8', darkCard, 0.5)
    const darkBarFg = resolveToken('px-bar-fg', { theme: 'dark', contrast: 'normal' })
    expect(contrastRatio(darkBarFg, darkLine)).toBeGreaterThanOrEqual(4.7)

    const darkHcLine = mix('#F2E9D8', darkCard, 0.78)
    const darkHcBarFg = resolveToken('px-bar-fg', { theme: 'dark', contrast: 'high' })
    expect(contrastRatio(darkHcBarFg, darkHcLine)).toBeGreaterThanOrEqual(7)
  })
})

describe('도트 부품', () => {
  it('선택 탭은 옅은 바탕·옅은 바탕 위 글자를 쓴다', () => {
    expect(declarationsFor('.px-tab[aria-pressed="true"]')).toMatchObject({
      background: 'var(--accent-soft)',
      color: 'var(--on-accent-soft)',
    })
  })

  it('탭 띠 비선택 글자는 8개 테마 × 라이트·다크에서 4.5:1, 고대비에서 7:1 이상', () => {
    const text = tokenOf(declarationsFor('.px-tab').color)
    const surface = tokenOf(declarationsFor('.px-strip').background)
    const failures = []
    for (const background of ['default', ...SKINS]) {
      for (const theme of ['light', 'dark']) {
        for (const contrast of ['normal', 'high']) {
          const palette = { background, theme, contrast }
          const fg = resolveToken(text, palette)
          const bg = resolveToken(surface, palette)
          const min = contrast === 'high' ? 7 : 4.5
          const ratio = contrastRatio(fg, bg)
          if (ratio < min) failures.push(`${background}/${theme}/${contrast} ${fg} on ${bg} = ${ratio.toFixed(2)} < ${min}`)
        }
      }
    }
    expect(failures).toEqual([])
    expect(declarationsFor('.px-tab').color, '비선택 탭은 본문색').toBe('var(--fg)')
  })

  it('고대비 형광펜 띠 위 글자는 8개 테마 × 라이트·다크 고대비에서 7:1 이상', () => {
    expect(declarationsFor('.px-highlight::before').background).toBe(
      'color-mix(in srgb, var(--accent) 42%, var(--card))',
    )
    const hcBand = declarationsFor(':root[data-contrast="high"] .px-highlight::before').background
    expect(hcBand).toBe('color-mix(in srgb, var(--accent) 31%, var(--card))')
    const t = Number(/^color-mix\(in srgb, var\(--accent\) (\d+)%, var\(--card\)\)$/.exec(hcBand)[1]) / 100

    const modes = {
      light: [blocks.get(':root[data-contrast="high"]').fg, [
        blocks.get(':root'),
        ...SKINS.map((skin) => blocks.get(`[data-skin-bg="${skin}"]`)),
      ]],
      dark: [blocks.get('[data-theme="dark"][data-contrast="high"]').fg, [
        blocks.get('[data-theme="dark"]'),
        ...SKINS.map((skin) => blocks.get(`[data-skin-bg="${skin}"][data-theme="dark"]`)),
      ]],
    }
    for (const [mode, [fg, themes]] of Object.entries(modes)) {
      expect(themes).toHaveLength(8)
      for (const { accent, card } of themes) {
        const band = mix(accent, card, t)
        expect(contrastRatio(fg, band), `${mode} HC ${fg} on ${band} (${accent}/${card})`).toBeGreaterThanOrEqual(7)
      }
    }
  })

  it('완료한 큰 체크는 옅은 바탕 위 글자색으로 그린다(고대비에서 바탕이 채움과 같아진다)', () => {
    expect(declarationsFor('.px-check-lg[data-state="done"]')).toMatchObject({
      background: 'var(--accent-soft)',
      color: 'var(--on-accent-soft)',
    })
  })

  it('비활성 큰 체크는 흐리다(상자는 span이라 감싼 button의 :disabled로 잡는다)', () => {
    expect(declarationsFor('button:disabled > .px-check-lg').opacity).toBe('.35')
  })

  it('조작 영역 확장은 44px 이상', () => {
    const hit = declarationsFor('.px-hit::before')
    expect(hit.width).toBe('max(100%, 44px)')
    expect(hit.height).toBe('max(100%, 44px)')
    expect(hit.position).toBe('absolute')
  })

  it('조작 영역은 부품의 position을 덮지 않는다', () => {
    expect(declarationsFor(':where(.px-hit)').position).toBe('relative')
    const positioned = []
    stylesheet.walkRules((rule) => {
      if (rule.selectors.includes('.px-hit') && rule.nodes.some((node) => node.prop === 'position')) {
        positioned.push(rule.selector)
      }
    })
    expect(positioned).toEqual([])
  })

  it('굵은 글자 설정이 탭·버튼에 닿는다', () => {
    expect(declarationsFor('.px-tab')['font-weight']).toBeUndefined()
    expect(declarationsFor('.px-btn')['font-weight']).toBeUndefined()
    expect(declarationsFor(':root[data-bold-text="1"] .px-tab')['font-weight']).toBe('700')
    expect(declarationsFor(':root[data-bold-text="1"] .px-btn')).toMatchObject({
      'font-family': expect.stringMatching(/^'Galmuri11'/),
      'font-weight': '700',
    })
  })

  it('reduced motion에서 px- 전환이 없다', () => {
    const selectors = new Set()
    stylesheet.walkAtRules('media', (media) => {
      if (media.params !== REDUCED_MOTION) return
      media.walkRules((rule) => {
        if (declarationsOf(rule).transition === 'none') rule.selectors.forEach((s) => selectors.add(s))
      })
    })
    for (const selector of ['.px-check', '.px-check-lg', '.px-tab']) {
      expect(selectors.has(selector), selector).toBe(true)
    }
  })

  it('하루 제목은 합성 굵기·기울임을 막는다(도스이야기는 굵기 하나뿐)', () => {
    expect(declarationsFor('.day-title')).toMatchObject({
      'font-synthesis': 'none',
      'font-family': expect.stringMatching(/^DOSIyagiBoldface, Galmuri11/),
      '-webkit-font-smoothing': 'none',
    })
  })

  it('@keyframes blink는 하나뿐이다', () => {
    let count = 0
    stylesheet.walkAtRules('keyframes', (rule) => {
      if (rule.params === 'blink') count += 1
    })
    expect(count).toBe(1)
  })
})

describe('공통 도트 창과 입력', () => {
  it('창의 제목은 남고 긴 본문만 스크롤된다', () => {
    expect(declarationsFor('.px-dialog > .px-dlg')).toMatchObject({
      margin: '0 auto', 'max-height': '90vh', display: 'flex', 'flex-direction': 'column',
    })
    expect(declarationsFor('.px-dlg-body')['overflow-y']).toBe('auto')
  })

  it('입력 포커스와 비활성 상태를 구분하고 마크다운 모서리를 둥글리지 않는다', () => {
    expect(declarationsFor('.px-field:focus-visible').outline).toContain('var(--focus-w)')
    expect(declarationsFor('.px-field:disabled').cursor).toBe('not-allowed')
    for (const selector of ['.md-preview pre', '.md-preview code']) {
      expect(declarationsFor(selector)).not.toHaveProperty('border-radius')
    }
  })

  it('이전 세대의 CSS 클래스가 공통 스타일에 다시 들어오지 않는다', () => {
    expect(css).not.toMatch(/\.[\w-]+-(?:retro|refined)\b/)
  })
})
