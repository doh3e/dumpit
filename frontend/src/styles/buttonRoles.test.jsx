// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import postcss from 'postcss'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { KindToggle } from '../components/dump/DumpItemRow'

afterEach(cleanup)

const srcDir = resolve(process.cwd(), 'src')
const stylesheet = postcss.parse(readFileSync(join(srcDir, 'index.css'), 'utf8'))
const STEP = (c) => `0 -2px 0 0 ${c}, 0 2px 0 0 ${c}, -2px 0 0 0 ${c}, 2px 0 0 0 ${c}`

const inMedia = (rule) => rule.parent?.type === 'atrule' && rule.parent.name === 'media'

function rulesFor(selector) {
  const rules = []
  stylesheet.walkRules((rule) => {
    if (!inMedia(rule) && rule.selectors.includes(selector)) rules.push(rule)
  })
  return rules
}

function declarationsFor(selector) {
  const rules = rulesFor(selector)
  expect(rules.length, `${selector} 규칙`).toBeGreaterThan(0)
  return Object.assign({}, ...rules.map((rule) => Object.fromEntries(
    rule.nodes.filter((node) => node.type === 'decl').map(({ prop, value }) => [prop, value]),
  )))
}

// padding 줄임 표기(1~4개 값)에서 [위, 오른쪽, 아래, 왼쪽]
function sides(value) {
  const [top, right = top, bottom = top, left = right] = value.trim().split(/\s+/)
  return [top, right, bottom, left]
}

const jsxSources = readdirSync(srcDir, { recursive: true })
  .filter((file) => file.endsWith('.jsx') && !/\.test\./.test(file))
  .map((file) => [file, readFileSync(join(srcDir, file), 'utf8')])

describe('버튼 역할 규격(스펙 §6.1)', () => {
  it('주·보조·확인창 파괴 버튼은 모두 상자 높이 40(보이는 44), 좌우 16, DungGeunMo 15다', () => {
    for (const selector of ['.px-btn', '.px-btn-sec', '.px-btn-danger']) {
      const d = declarationsFor(selector)
      expect(d['min-height'], selector).toBe('40px')
      expect(d.padding, `${selector} 두 줄로 접혀도 위아래 여백이 남는다`).toBe('8px 16px')
      expect(d['font-size'], selector).toBe('.9375rem')
      expect(d['font-family'], selector).toMatch(/^'DungGeunMo'/)
      expect(d.display, selector).toBe('inline-flex')
      expect(d.gap, selector).toBe('8px')
      expect(d.margin, `${selector} 바깥 상자가 같아야 한 줄에서 면이 나란하다`).toBe('2px 2px 4px')
    }
  })

  it('큰 주 버튼은 48, 16px 글자다', () => {
    expect(declarationsFor('.px-btn-lg')).toMatchObject({ 'min-height': '48px', 'font-size': '1rem' })
  })

  it('보조 버튼은 계단 테두리 아래에 4px 그림자를 두고 그만큼 아래 여백을 둔다', () => {
    const sec = declarationsFor('.px-btn-sec')
    expect(sec['box-shadow']).toBe(`${STEP('var(--px-line)')}, 0 4px 0 0 var(--px-line)`)
    expect(sides(sec.margin)[2]).toBe('4px')
  })

  it('보조 위험 버튼은 보조 버튼 모양에 글자만 위험색이다', () => {
    const d = declarationsFor('.px-btn-sec-danger')
    expect(d.color).toBe('var(--danger-text)')
    expect(Object.keys(d)).toEqual(['color'])
  })

  it('확인창 파괴 동작은 위험색 계단 테두리를 그대로 쓴다', () => {
    expect(declarationsFor('.px-btn-danger')['box-shadow']).toBe(STEP('var(--danger-text)'))
  })

  it('대화상자 아래 줄의 .px-btn 치수 덮어쓰기가 없다', () => {
    expect(rulesFor('.px-dlg-foot .px-btn')).toEqual([])
  })

  it('글자 링크는 누르는 높이 44, Galmuri11 14다', () => {
    expect(declarationsFor('.px-tbtn')).toMatchObject({
      'min-height': '44px',
      'font-size': '.875rem',
      'font-family': expect.stringMatching(/^'Galmuri11'/),
    })
  })

  it('CSS에서 글자 링크의 높이·글자 크기를 덮어쓰지 않는다', () => {
    const offenders = []
    stylesheet.walkRules((rule) => {
      if (!rule.selectors.some((s) => s.includes('.px-tbtn') && s !== '.px-tbtn')) return
      for (const node of rule.nodes) {
        if (node.type === 'decl' && ['min-height', 'height', 'font-size'].includes(node.prop)) {
          offenders.push(`${rule.selector} ${node.prop}`)
        }
      }
    })
    expect(offenders).toEqual([])
  })

  it('고르는 칸은 44다', () => {
    expect(declarationsFor('.px-cell')['min-height']).toBe('44px')
  })

  it('고른 칸의 안쪽 2px 테두리는 on-accent-soft — 고대비에서 accent-soft 바탕과 같은 accent-text면 묻힌다(앱 onAccentSoft)', () => {
    expect(declarationsFor('.px-cell[aria-pressed="true"]')['box-shadow']).toBe('inset 0 0 0 2px var(--on-accent-soft)')
  })

  it('타일은 보조 버튼 모양의 세로 배치, 최소 96이다', () => {
    const tile = declarationsFor('.px-tile')
    expect(tile).toMatchObject({
      display: 'flex',
      'flex-direction': 'column',
      'align-items': 'center',
      'justify-content': 'center',
      gap: '4px',
      'min-height': '96px',
      padding: '8px',
      background: 'var(--card)',
      'box-shadow': declarationsFor('.px-btn-sec')['box-shadow'],
    })
    expect(declarationsFor('.px-tile-name')).toMatchObject({
      'font-family': expect.stringMatching(/^'Galmuri11'/),
      'font-size': '.9375rem',
      'font-weight': '700',
    })
    expect(declarationsFor('.px-tile-value')).toMatchObject({ 'font-size': '.8125rem', color: 'var(--sub)' })
  })

  it('탭은 36 띠 안에 있다', () => {
    expect(declarationsFor('.px-strip').height).toBe('36px')
  })

  it('브레인덤프 토글(.dump-kt)은 치수를 갖지 않는다 — 치수는 .px-strip·.px-tab이 정한다', () => {
    const offenders = []
    stylesheet.walkRules((rule) => {
      if (!rule.selectors.some((s) => /\.dump-kt\b/.test(s))) return
      if (rule.selectors.some((s) => /\.dump-kt(-modes)?\s*>/.test(s) || s.includes('.dump-kt-modes'))) {
        offenders.push(rule.selector)
      }
      for (const node of rule.nodes) {
        if (node.type === 'decl' && /^(padding|margin|font-size|line-height|min-height|height)/.test(node.prop)) {
          offenders.push(`${rule.selector} ${node.prop}`)
        }
      }
    })
    expect(offenders).toEqual([])
  })

  it('만들기 줄은 큰 버튼 바깥 상자(48 + 여백 2·4)를 넣고도 72를 넘지 않는다(.dump-ocol 184 계산)', () => {
    const bar = declarationsFor('.dump-mkbar-in')
    expect(bar['min-height']).toBe('72px')
    const [top, , bottom] = sides(bar.padding).map((v) => Number.parseFloat(v))
    const lg = Number.parseFloat(declarationsFor('.px-btn-lg')['min-height'])
    const [mTop, , mBottom] = sides(declarationsFor('.px-btn').margin).map((v) => Number.parseFloat(v))
    expect(top + lg + mTop + mBottom + bottom).toBeLessThanOrEqual(72)
    const sticky = rulesFor('.dump-ocol').filter((rule) => rule.parent?.type !== 'atrule' || rule.parent.name === 'layer')
    expect(sticky.flatMap((rule) => rule.nodes).some((node) => node.prop === 'max-height' && node.value.includes('184px'))).toBe(true)
  })

  it('브레인덤프·체험판 전용 버튼에 치수 규칙이 없다', () => {
    for (const selector of ['.dump-go', '.dump-btn', '.dump-tbtn', '.sbx-go']) {
      const sized = rulesFor(selector).flatMap((rule) => rule.nodes)
        .filter((node) => node.type === 'decl' && /^(padding|min-height|height|font-size)/.test(node.prop))
      expect(sized, selector).toEqual([])
    }
  })

  it('화면은 전용 버튼 클래스 대신 역할 클래스를 쓴다', () => {
    const offenders = jsxSources
      .filter(([, text]) => /\b(dump-go|dump-btn|dump-tbtn|sbx-go)\b/.test(text))
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })

  it('jsx에 높이 덮어쓰기(!min-h-·!py-)가 없다', () => {
    const offenders = jsxSources.flatMap(([file, text]) =>
      [...text.matchAll(/!(min-h|py)-[\w[\]]+/g)].map((m) => `${file}: ${m[0]}`))
    expect(offenders).toEqual([])
  })

  it('줄을 여는 글자 링크는 px-tbtn-start로 안쪽 8만큼 당겨 글자를 콘텐츠 선에 맞춘다(앱 marginLeft: -TEXT_LINK_PAD)', () => {
    expect(declarationsFor('.px-tbtn-start')).toEqual({ 'margin-left': '-8px' })
    const adHoc = jsxSources.flatMap(([file, text]) =>
      [...text.matchAll(/className="[^"]*\bpx-tbtn\b[^"]*![pm]l-[^"]*"/g)].map((m) => `${file}: ${m[0]}`))
    expect(adHoc).toEqual([])
    const starts = Object.fromEntries(jsxSources
      .map(([file, text]) => [file.replaceAll('\\', '/'), (text.match(/\bpx-tbtn px-tbtn-start\b/g) ?? []).length])
      .filter(([, count]) => count > 0))
    expect(starts).toEqual({
      'components/EditTaskModal.jsx': 2,
      'components/NoticeModal.jsx': 1,
      'components/legal/LegalPage.jsx': 1,
      'components/sticker/StickerSlot.jsx': 1,
      'components/tour/DashboardTour.jsx': 1,
      'pages/AchievementsPage.jsx': 2,
      'pages/ShopPage.jsx': 2,
      'pages/StatsPage.jsx': 1,
    })
  })

  it('브레인덤프 종류 토글은 탭 규격(36 띠 안의 탭, 누르는 영역 44)이다', () => {
    render(<KindToggle title="장보기" kind="TASK" onKind={() => {}} />)
    const group = screen.getByRole('group', { name: '장보기 종류' })
    expect(group).toHaveClass('px-strip')
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(3)
    for (const button of buttons) expect(button).toHaveClass('px-tab', 'px-hit')
  })
})
