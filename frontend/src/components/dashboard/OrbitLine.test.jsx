// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OrbitLine from './OrbitLine'
import { orbitPos } from './orbitPos'
import { PLANET_SPRITES } from '../../shop/registry'

const at = (h, m = 0) => new Date(2026, 11, 9, h, m)
const NOW = at(15, 12)
const PLANET = { name: '테스트 행성', img: '/planet.png' }

const BOOK = { id: 1, title: '책 20쪽 읽고 한 줄 메모', at: at(18), minutes: 25, done: false }
const BOOK_NAME = '책 20쪽 읽고 한 줄 메모, 18:00 마감, 25분 소요'

function renderOrbit(props = {}) {
  return render(<OrbitLine now={NOW} items={[BOOK]} planet={PLANET} {...props} />)
}

const dots = (container) => [...container.querySelectorAll('.orbit-dot')]
const timeLabels = (container) => [...container.querySelectorAll('.orbit-time')]
const planetBox = (container) => container.querySelector('.orbit-planet')
const passed = (container) => container.querySelector('.orbit-passed')

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.devicePixelRatio = 1
})

describe('orbitPos', () => {
  it('9~22시에서 15:12는 47.7(소수 한 자리)', () => {
    expect(orbitPos(at(15, 12), 9, 22)).toBe(47.7)
  })

  it('활동 시작 전은 0, 23:59는 100으로 자른다', () => {
    expect(orbitPos(at(8), 9, 22)).toBe(0)
    expect(orbitPos(at(23, 59), 9, 22)).toBe(100)
    expect(orbitPos(at(22, 30), 9, 22)).toBe(100)
  })

  it('끝 ≤ 시작이면 9~22시로 계산한다', () => {
    expect(orbitPos(at(15, 12), 22, 9)).toBe(47.7)
    expect(orbitPos(at(15, 12), 10, 10)).toBe(47.7)
  })

  it('시간 범위를 빼면 9~22시, 다른 범위는 그 범위로 계산한다', () => {
    expect(orbitPos(at(15, 12))).toBe(47.7)
    expect(orbitPos(at(14), 8, 20)).toBe(50)
  })
})

describe('OrbitLine 그리기', () => {
  it('끝 글자는 시작·끝 시각이다', () => {
    renderOrbit()
    expect(screen.getByText('9시')).toHaveClass('orbit-end')
    expect(screen.getByText('22시')).toHaveClass('orbit-end')
  })

  it('끝 글자는 설정 시각을 따르고, 잘못된 설정이면 9시·22시다', () => {
    const { rerender } = renderOrbit({ startHour: 8, endHour: 20 })
    expect(screen.getByText('8시')).toBeInTheDocument()
    expect(screen.getByText('20시')).toBeInTheDocument()
    rerender(<OrbitLine now={NOW} items={[BOOK]} planet={PLANET} startHour={22} endHour={9} />)
    expect(screen.getByText('9시')).toBeInTheDocument()
    expect(screen.getByText('22시')).toBeInTheDocument()
  })

  it('지나온 선 너비와 행성 위치는 지금 위치 %다', () => {
    const { container } = renderOrbit()
    expect(passed(container).style.width).toBe('47.7%')
    expect(planetBox(container).style.left).toBe('47.7%')
  })

  it('행성 위에 "지금" 글자가 있다', () => {
    renderOrbit()
    const now = screen.getByText('지금')
    expect(now).toHaveClass('orbit-now', 'font-galmuri', 'text-xs', 'font-bold', 'text-primary')
    expect(now.style.left).toBe('47.7%')
  })

  it('점은 type=button·px-hit 버튼이고 마감 위치에 찍힌다', () => {
    const { container } = renderOrbit()
    const dot = screen.getByRole('button', { name: BOOK_NAME })
    expect(dot).toHaveAttribute('type', 'button')
    expect(dot).toHaveClass('orbit-dot', 'px-hit')
    expect(dot.style.left).toBe('69.2%')
    expect(timeLabels(container)[0]).toHaveTextContent('18:00')
    expect(timeLabels(container)[0].style.left).toBe('69.2%')
  })

  it('끝낸 점에만 data-done이 있고 이름 끝에 "끝냄"이 붙는다', () => {
    renderOrbit({
      items: [
        { id: 1, title: '보고서', at: at(10), minutes: null, done: true },
        { id: 2, title: '산책', at: at(20), minutes: 30, done: false },
      ],
    })
    expect(screen.getByRole('button', { name: '보고서, 10:00 마감, 끝냄' })).toHaveAttribute('data-done')
    expect(screen.getByRole('button', { name: '산책, 20:00 마감, 30분 소요' })).not.toHaveAttribute('data-done')
  })

  it('행성은 32칸 PNG를 crispPx(32, 32, dpr) 크기로 pixelated 그린다', () => {
    window.devicePixelRatio = 1.25
    const { container } = renderOrbit()
    const box = planetBox(container)
    expect(box.style.width).toBe('25.6px')
    expect(box.style.height).toBe('25.6px')
    expect(box.style.marginLeft).toBe('-12.8px')
    const img = box.querySelector('img')
    expect(img).toHaveAttribute('src', '/planet.png')
    expect(img.style.width).toBe('25.6px')
    expect(img.style.height).toBe('25.6px')
    expect(img.style.imageRendering).toBe('pixelated')
  })

  it('행성을 안 넘기면 기본 행성을 그린다', () => {
    const { container } = renderOrbit({ planet: undefined })
    expect(planetBox(container).querySelector('img')).toHaveAttribute('src', PLANET_SPRITES.default.img)
  })

  it('시각이 없는 할 일은 점을 찍지 않는다', () => {
    const { container } = renderOrbit({ items: [BOOK, { id: 9, title: '날짜 없음', at: new Date(Number.NaN), minutes: null, done: false }] })
    expect(dots(container)).toHaveLength(1)
  })
})

describe('OrbitLine 경계 시각(Review Focus 1)', () => {
  const EDGE_ITEMS = [
    { id: 1, title: '아침 운동', at: at(7, 30), minutes: null, done: false },
    { id: 2, title: '밤 정리', at: at(22, 30), minutes: null, done: false },
    { id: 3, title: '오늘까지', at: at(23, 59), minutes: null, done: false },
  ]

  it('9시 전·22시 뒤·23:59 마감 점은 줄 양 끝에 붙는다', () => {
    renderOrbit({ items: EDGE_ITEMS })
    expect(screen.getByRole('button', { name: '아침 운동, 07:30 마감' }).style.left).toBe('0%')
    expect(screen.getByRole('button', { name: '밤 정리, 22:30 마감' }).style.left).toBe('100%')
    expect(screen.getByRole('button', { name: '오늘까지, 23:59 마감' }).style.left).toBe('100%')
  })

  it('지금이 활동시간 밖이면 행성·지나온 선은 끝에 붙는다', () => {
    const { container, rerender } = renderOrbit({ now: at(6, 40) })
    expect(planetBox(container).style.left).toBe('0%')
    expect(passed(container).style.width).toBe('0%')
    rerender(<OrbitLine now={at(23, 10)} items={[BOOK]} planet={PLANET} />)
    expect(planetBox(container).style.left).toBe('100%')
    expect(passed(container).style.width).toBe('100%')
  })

  it('잘못된 설정(끝 ≤ 시작)이면 9~22시 줄에 찍는다', () => {
    const { container } = renderOrbit({ startHour: 22, endHour: 9 })
    expect(screen.getByRole('button', { name: BOOK_NAME }).style.left).toBe('69.2%')
    expect(passed(container).style.width).toBe('47.7%')
  })
})

describe('OrbitLine 가까운 시각(Review Focus 2)', () => {
  it('18:00과 18:30이면 18:30 글자만 숨고 점·이름은 둘 다 남는다', () => {
    const { container } = renderOrbit({
      items: [
        BOOK,
        { id: 2, title: '산책', at: at(18, 30), minutes: null, done: false },
      ],
    })
    expect(dots(container)).toHaveLength(2)
    expect(screen.getByRole('button', { name: BOOK_NAME })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '산책, 18:30 마감' })).toBeInTheDocument()
    const [first, second] = timeLabels(container)
    expect(first).toHaveTextContent('18:00')
    expect(first).toBeVisible()
    expect(second).toHaveTextContent('18:30')
    expect(second).toHaveStyle({ visibility: 'hidden' })
  })

  it('숨긴 글자는 기준이 되지 않는다 — 앞에 보인 글자와 비교한다', () => {
    const { container } = renderOrbit({
      items: [
        { id: 3, title: '저녁', at: at(19), minutes: null, done: false },
        BOOK,
        { id: 2, title: '산책', at: at(18, 30), minutes: null, done: false },
      ],
    })
    const labels = timeLabels(container)
    expect(labels.map((l) => l.textContent)).toEqual(['18:00', '18:30', '19:00'])
    expect(labels.map((l) => l.style.visibility)).toEqual(['', 'hidden', ''])
  })

  it('좁은 폭에서는 7%가 아니라 글자 너비 + 4px만큼 띄운다', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      return this.classList.contains('orbit-probe') ? 37 : 0
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      if (this.classList.contains('orbit-line')) return { left: 0, right: 316, width: 316, top: 0, bottom: 80, height: 80, x: 0, y: 0 }
      return { left: 0, right: 0, width: 0, top: 0, bottom: 0, height: 0, x: 0, y: 0 }
    })
    // (37 + 4) / 316 = 13.0% — 18:00(69.2)과 19:00(76.9)은 7.7 차이라 숨고, 21:00(92.3)은 보인다
    const { container } = renderOrbit({
      items: [
        BOOK,
        { id: 2, title: '저녁', at: at(19), minutes: null, done: false },
        { id: 3, title: '정리', at: at(21), minutes: null, done: false },
      ],
    })
    expect(timeLabels(container).map((l) => l.style.visibility)).toEqual(['', 'hidden', ''])
  })

  it('넓은 폭에서는 7% 규칙 그대로다', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      return this.classList.contains('orbit-probe') ? 37 : 0
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      if (this.classList.contains('orbit-line')) return { left: 0, right: 748, width: 748, top: 0, bottom: 80, height: 80, x: 0, y: 0 }
      return { left: 0, right: 0, width: 0, top: 0, bottom: 0, height: 0, x: 0, y: 0 }
    })
    const { container } = renderOrbit({
      items: [
        BOOK,
        { id: 2, title: '산책', at: at(18, 30), minutes: null, done: false },
        { id: 3, title: '저녁', at: at(19), minutes: null, done: false },
      ],
    })
    expect(timeLabels(container).map((l) => l.style.visibility)).toEqual(['', 'hidden', ''])
  })

  it('같은 시각 할 일 여럿이면 첫 글자만 보이고 점은 모두 남는다', () => {
    const { container } = renderOrbit({
      items: [
        { id: 1, title: '가', at: at(23, 59), minutes: null, done: false },
        { id: 2, title: '나', at: at(23, 59), minutes: null, done: false },
        { id: 3, title: '다', at: at(23, 59), minutes: null, done: true },
      ],
    })
    expect(dots(container)).toHaveLength(3)
    expect(timeLabels(container).map((l) => l.style.visibility)).toEqual(['', 'hidden', 'hidden'])
    expect(screen.getByRole('button', { name: '다, 23:59 마감, 끝냄' })).toBeInTheDocument()
  })
})

describe('OrbitLine 행성과 줄 끝 시각 글자', () => {
  // 줄 폭 width, "9시" 30px(left -2px), "22시" 36px(right -2px), 행성 32px(dpr 1)
  function mockLayout(width) {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function w() {
      if (this.classList.contains('orbit-probe')) return 37
      if (this.classList.contains('orbit-end-start')) return 30
      if (this.classList.contains('orbit-end-end')) return 36
      return 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function l() {
      if (this.classList.contains('orbit-end-start')) return -2
      if (this.classList.contains('orbit-end-end')) return width + 2 - 36
      return 0
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      if (this.classList.contains('orbit-line')) return { left: 0, right: width, width, top: 0, bottom: 80, height: 80, x: 0, y: 0 }
      return { left: 0, right: 0, width: 0, top: 0, bottom: 0, height: 0, x: 0, y: 0 }
    })
  }
  const ends = (container) => ['.orbit-end-start', '.orbit-end-end']
    .map((sel) => container.querySelector(sel).style.visibility)

  it('지금이 시작 전이면 행성이 덮는 "9시"만 숨는다', () => {
    mockLayout(316)
    const { container } = renderOrbit({ now: at(8, 30) })
    expect(ends(container)).toEqual(['hidden', ''])
    expect(container.querySelector('.orbit-end-start')).toHaveTextContent('9시')
  })

  it('지금이 끝 뒤면 행성이 덮는 "22시"만 숨는다', () => {
    mockLayout(316)
    const { container } = renderOrbit({ now: at(22, 30) })
    expect(ends(container)).toEqual(['', 'hidden'])
  })

  it('낮에는 둘 다 보이고 행성 위치는 그대로다', () => {
    mockLayout(316)
    const { container } = renderOrbit({ now: NOW })
    expect(ends(container)).toEqual(['', ''])
    expect(planetBox(container).style.left).toBe(`${orbitPos(NOW, 9, 22)}%`)
  })

  it('겹침은 px로 잰다 — 21:00은 좁은 줄에서는 덮어서 숨고 넓은 줄에서는 보인다', () => {
    mockLayout(316)
    const narrow = renderOrbit({ now: at(21) })
    expect(ends(narrow.container)).toEqual(['', 'hidden'])
    narrow.unmount()
    vi.restoreAllMocks()

    mockLayout(1004)
    const { container } = renderOrbit({ now: at(21) })
    expect(ends(container)).toEqual(['', ''])
  })

  it('아직 재지 못했으면(폭 0) 숨기지 않는다', () => {
    const { container } = renderOrbit({ now: at(8, 30) })
    expect(ends(container)).toEqual(['', ''])
  })
})

describe('OrbitLine 말풍선', () => {
  const tooltip = () => screen.queryByRole('tooltip')

  it('점에 포커스하면 제목과 "18:00 마감 · 25분 소요" 말풍선이 뜬다', () => {
    renderOrbit()
    expect(tooltip()).toBeNull()
    act(() => { screen.getByRole('button', { name: BOOK_NAME }).focus() })
    expect(tooltip()).toHaveClass('orbit-tip', 'px-pop')
    expect(within(tooltip()).getByText('책 20쪽 읽고 한 줄 메모')).toHaveClass('font-galmuri', 'text-sm', 'font-bold')
    const meta = within(tooltip()).getByText('18:00 마감 · 25분 소요')
    expect(meta).toHaveClass('font-dungeon', 'text-xs', 'text-sub')
  })

  it('분이 없으면 "18:00 마감"이고 코인은 쓰지 않는다', () => {
    renderOrbit({ items: [{ ...BOOK, minutes: null }] })
    act(() => { screen.getByRole('button', { name: '책 20쪽 읽고 한 줄 메모, 18:00 마감' }).focus() })
    expect(within(tooltip()).getByText('18:00 마감')).toBeInTheDocument()
    expect(tooltip().textContent).not.toMatch(/\+|코인|소요/)
    expect(tooltip().querySelector('svg, img')).toBeNull()
  })

  it('blur하면 닫힌다', () => {
    renderOrbit()
    const dot = screen.getByRole('button', { name: BOOK_NAME })
    act(() => { dot.focus() })
    act(() => { dot.blur() })
    expect(tooltip()).toBeNull()
  })

  it('마우스를 올리면 뜨고 내리면 닫힌다', () => {
    renderOrbit()
    const dot = screen.getByRole('button', { name: BOOK_NAME })
    fireEvent.mouseEnter(dot)
    expect(tooltip()).toHaveTextContent('18:00 마감 · 25분 소요')
    fireEvent.mouseLeave(dot)
    expect(tooltip()).toBeNull()
  })

  it('말풍선 위로 마우스를 옮겨도 닫히지 않는다', () => {
    renderOrbit()
    const dot = screen.getByRole('button', { name: BOOK_NAME })
    fireEvent.mouseEnter(dot)
    const tip = tooltip()
    fireEvent.mouseLeave(dot, { relatedTarget: tip })
    expect(tooltip()).not.toBeNull()
    fireEvent.mouseLeave(tip)
    expect(tooltip()).toBeNull()
  })

  it('Escape로 닫히고 포커스는 점에 남는다', () => {
    renderOrbit()
    const dot = screen.getByRole('button', { name: BOOK_NAME })
    act(() => { dot.focus() })
    expect(tooltip()).not.toBeNull()
    fireEvent.keyDown(dot, { key: 'Escape' })
    expect(tooltip()).toBeNull()
    expect(dot).toHaveFocus()
  })

  it('누르면 고정되어 마우스가 나가도 남고, 다시 누르면 닫힌다', () => {
    renderOrbit()
    const dot = screen.getByRole('button', { name: BOOK_NAME })
    fireEvent.mouseEnter(dot)
    fireEvent.click(dot)
    fireEvent.mouseLeave(dot)
    expect(tooltip()).toHaveTextContent('책 20쪽 읽고 한 줄 메모')
    fireEvent.click(dot)
    expect(tooltip()).toBeNull()
  })

  it('고정된 말풍선은 바깥을 누르면 풀린다', () => {
    render(
      <>
        <p>바깥</p>
        <OrbitLine now={NOW} items={[BOOK]} planet={PLANET} />
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: BOOK_NAME }))
    expect(tooltip()).not.toBeNull()
    fireEvent.mouseDown(tooltip())
    expect(tooltip()).not.toBeNull()
    fireEvent.mouseDown(screen.getByText('바깥'))
    expect(tooltip()).toBeNull()
  })

  it('고정된 말풍선도 Escape로 닫힌다', () => {
    renderOrbit()
    const dot = screen.getByRole('button', { name: BOOK_NAME })
    act(() => { dot.focus() })
    fireEvent.click(dot)
    fireEvent.keyDown(dot, { key: 'Escape' })
    expect(tooltip()).toBeNull()
    expect(dot).toHaveFocus()
    fireEvent.mouseEnter(dot)
    expect(tooltip()).not.toBeNull()
  })

  it('말풍선은 점 위치에 뜬다', () => {
    renderOrbit()
    fireEvent.mouseEnter(screen.getByRole('button', { name: BOOK_NAME }))
    expect(tooltip().style.left).toBe('69.2%')
  })

  it('줄 끝 점의 말풍선은 줄 밖(여백 6px 너머)으로 나가지 않게 안쪽으로 민다', () => {
    const items = [
      { id: 1, title: '아침', at: at(8), minutes: null, done: false },
      { id: 2, title: '오늘까지', at: at(23, 59), minutes: null, done: false },
    ]
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      return this.classList.contains('orbit-tip') ? 200 : 0
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      if (this.classList.contains('orbit-line')) return { left: 20, right: 320, width: 300, top: 0, bottom: 80, height: 80, x: 20, y: 0 }
      return { left: 0, right: 0, width: 0, top: 0, bottom: 0, height: 0, x: 0, y: 0 }
    })
    renderOrbit({ items })
    fireEvent.mouseEnter(screen.getByRole('button', { name: '아침, 08:00 마감' }))
    // 가운데 20 - 100 = -80, 왼쪽 한계 14 → 94px 오른쪽으로
    expect(tooltip().style.getPropertyValue('--tip-shift')).toBe('94px')
    fireEvent.mouseLeave(screen.getByRole('button', { name: '아침, 08:00 마감' }))
    fireEvent.mouseEnter(screen.getByRole('button', { name: '오늘까지, 23:59 마감' }))
    // 가운데 320 + 100 = 420, 오른쪽 한계 326 → 94px 왼쪽으로
    expect(tooltip().style.getPropertyValue('--tip-shift')).toBe('-94px')
  })

  it('가운데 점의 말풍선은 밀지 않는다', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      return this.classList.contains('orbit-tip') ? 200 : 0
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      if (this.classList.contains('orbit-line')) return { left: 20, right: 620, width: 600, top: 0, bottom: 80, height: 80, x: 20, y: 0 }
      return { left: 0, right: 0, width: 0, top: 0, bottom: 0, height: 0, x: 0, y: 0 }
    })
    renderOrbit()
    fireEvent.mouseEnter(screen.getByRole('button', { name: BOOK_NAME }))
    expect(tooltip().style.getPropertyValue('--tip-shift')).toBe('0px')
  })
})

describe('궤도선 스타일', () => {
  const stylesheet = postcss.parse(readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8'))

  function rulesFor(selector) {
    const rules = []
    stylesheet.walkRules((rule) => {
      if (rule.parent?.type === 'atrule' && rule.parent.name === 'media') return
      if (rule.selectors.includes(selector)) rules.push(rule)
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

  it('틀·선·지나온 선은 시안 값을 쓴다', () => {
    expect(declarationsFor('.orbit-line')).toMatchObject({ position: 'relative', isolation: 'isolate', height: '80px', margin: '24px 6px 4px' })
    expect(declarationsFor('.orbit-line .orbit-rail')).toMatchObject({ position: 'absolute', left: '0', right: '0', top: '44px', 'border-top': '2px dotted var(--sub)' })
    expect(declarationsFor('.orbit-line .orbit-passed')).toMatchObject({ position: 'absolute', left: '0', top: '44px', 'border-top': '2px solid var(--accent-fill)' })
  })

  it('점은 12×12 카드색 + 계단선 안쪽 테두리, 끝낸 점은 대표색 채움이다', () => {
    expect(declarationsFor('.orbit-line .orbit-dot')).toMatchObject({
      position: 'absolute',
      top: '39px',
      width: '12px',
      height: '12px',
      'margin-left': '-6px',
      background: 'var(--card)',
      'box-shadow': 'inset 0 0 0 2px var(--px-line)',
    })
    expect(declarationsFor('.orbit-line .orbit-dot[data-done]')).toMatchObject({
      background: 'var(--accent-fill)',
      'box-shadow': 'inset 0 0 0 2px var(--accent-fill)',
    })
  })

  it('F17: .px-hit은 position을 특이도 0으로만 정해 점의 absolute를 덮지 않는다', () => {
    const positioned = []
    stylesheet.walkDecls('position', (decl) => {
      if (decl.parent.selectors?.some((s) => /\.px-hit(?!::before)/.test(s))) positioned.push(decl.parent.selector)
    })
    expect(positioned).toEqual([':where(.px-hit)'])
  })

  it('가까운 점끼리 겹친 44px 영역은 점 상자 아래로 깔린다', () => {
    expect(declarationsFor('.orbit-line .orbit-dot::before')).toMatchObject({ 'z-index': '-1' })
    expect(declarationsFor('.orbit-line .orbit-rail')['pointer-events']).toBe('none')
    expect(declarationsFor('.orbit-line .orbit-passed')['pointer-events']).toBe('none')
  })

  it('점 아래 시각·끝 글자·행성·"지금" 위치', () => {
    expect(declarationsFor('.orbit-line .orbit-time')).toMatchObject({ position: 'absolute', top: '58px', transform: 'translateX(-50%)' })
    expect(declarationsFor('.orbit-line .orbit-end')).toMatchObject({ position: 'absolute', top: '22px' })
    expect(declarationsFor('.orbit-line .orbit-end-start')).toMatchObject({ left: '-2px' })
    expect(declarationsFor('.orbit-line .orbit-end-end')).toMatchObject({ right: '-2px' })
    expect(declarationsFor('.orbit-line .orbit-planet')).toMatchObject({ position: 'absolute', top: '8px', 'pointer-events': 'none' })
    expect(declarationsFor('.orbit-line .orbit-now')).toMatchObject({ position: 'absolute', top: '-14px', transform: 'translateX(-50%)' })
  })

  it('말풍선은 위로 뜨고 아래로 향한 계단 꼬리가 있다', () => {
    const tip = declarationsFor('.orbit-line .orbit-tip')
    expect(tip).toMatchObject({ position: 'absolute', margin: '0', 'max-width': 'min(230px, calc(100% + 12px))' })
    expect(tip.bottom).toBe('54px')
    expect(tip.transform).toBe('translateX(calc(-50% + var(--tip-shift, 0px)))')
    const tail = declarationsFor('.orbit-line .orbit-tip::before')
    expect(tail).toMatchObject({ bottom: '-8px', width: '8px', height: '6px', background: 'var(--px-line)' })
    expect(tail['clip-path']).toBe('polygon(0 0, 8px 0, 8px 4px, 6px 4px, 6px 6px, 2px 6px, 2px 4px, 0 4px)')
  })

  it('궤도선 규칙에는 하드코딩 색이 없다', () => {
    const found = []
    stylesheet.walkRules((rule) => {
      if (rule.selectors.some((s) => s.includes('.orbit-'))) found.push(rule)
    })
    expect(found.length).toBeGreaterThan(0)
    for (const rule of found) expect(rule.toString(), rule.selector).not.toMatch(/#[0-9a-f]{3,8}\b/i)
  })
})
