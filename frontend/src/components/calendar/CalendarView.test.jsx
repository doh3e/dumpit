// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CalendarView from './CalendarView'

// 2026년 12월: 1일이 화요일(열 2), 9일(수)이 오늘
const TODAY = new Date(2026, 11, 9, 15, 0)
const TASK = { taskId: 1, title: '보고서 마감', deadline: '2026-12-16T18:00:00' }
const EVENT = { id: 'g-1', summary: '주간 회의', start: '2026-12-16T10:00:00', end: '2026-12-16T11:00:00' }

function renderView(props = {}) {
  const handlers = { onPrevMonth: vi.fn(), onNextMonth: vi.fn(), onImport: vi.fn() }
  const utils = render(
    <CalendarView year={2026} month={11} today={TODAY} tasks={[TASK]} events={[EVENT]} {...handlers} {...props} />,
  )
  return { ...utils, ...handlers }
}

const day = (name) => screen.getByRole('button', { name: new RegExp(`^12월 ${name}일`) })

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('CalendarView 머리 띠·격자', () => {
  it('머리 띠는 .px-strip에 "2026. 12"와 이전·다음 달 버튼을 둔다', () => {
    const { onPrevMonth, onNextMonth } = renderView()
    const label = screen.getByText('2026. 12')
    expect(label).toHaveClass('font-dungeon')
    expect(label.closest('.px-strip')).toHaveClass('cal-strip')

    const prev = screen.getByRole('button', { name: '이전 달' })
    const next = screen.getByRole('button', { name: '다음 달' })
    expect(prev).toHaveClass('px-hit')
    expect(next).toHaveClass('px-hit')
    expect(prev).toHaveTextContent('<')
    expect(next).toHaveTextContent('>')

    fireEvent.click(prev)
    fireEvent.click(next)
    expect(onPrevMonth).toHaveBeenCalledTimes(1)
    expect(onNextMonth).toHaveBeenCalledTimes(1)
  })

  it('7열 격자에 일~토 요일 줄을 두고 1일을 요일 열에 맞춘다', () => {
    const { container } = renderView()
    const grid = container.querySelector('.cal-grid')
    const weekdays = [...grid.querySelectorAll('.cal-dow')].map((el) => el.textContent)
    expect(weekdays).toEqual(['일', '월', '화', '수', '목', '금', '토'])

    const cells = [...grid.querySelectorAll('.cal-cell')]
    expect(cells).toHaveLength(2 + 31)
    expect(cells[0]).toBeEmptyDOMElement()
    expect(cells[1]).toBeEmptyDOMElement()
    expect(within(cells[2]).getByRole('button')).toHaveTextContent(/^1$/)
  })

  it('오늘 칸은 대표색 글자와 표시 속성을 갖고 aria-current="date"다', () => {
    renderView()
    const today = day(9)
    expect(today).toHaveClass('text-primary')
    expect(today).toHaveAttribute('data-today')
    expect(today).toHaveAttribute('aria-current', 'date')
    expect(day(10)).not.toHaveClass('text-primary')
    expect(day(10)).not.toHaveAttribute('aria-current')
  })

  it('태스크 점은 대표색 채움, 구글 점은 .gcal-dot이다', () => {
    renderView({
      tasks: [TASK, { taskId: 2, title: '운동', deadline: [2026, 12, 20, 7, 0] }],
      events: [EVENT, { id: 'g-2', summary: '저녁 약속', start: '2026-12-22T19:00:00', end: '2026-12-22T21:00:00' }],
    })
    const both = day(16)
    expect(both).toHaveAccessibleName('12월 16일, 할 일 1개, 일정 1개')
    const dots = both.querySelectorAll('.cal-dots > i')
    expect(dots).toHaveLength(2)
    expect(dots[0]).toHaveClass('bg-primary')
    expect(dots[1]).toHaveClass('gcal-dot')

    expect(day(20).querySelectorAll('.cal-dots > i.bg-primary')).toHaveLength(1)
    expect(day(20).querySelectorAll('.cal-dots > i.gcal-dot')).toHaveLength(0)
    expect(day(22).querySelectorAll('.cal-dots > i.gcal-dot')).toHaveLength(1)
    expect(day(22).querySelectorAll('.cal-dots > i.bg-primary')).toHaveLength(0)
  })

  it('항목 없는 날은 tabIndex -1이고 hover·누름에 반응하지 않는다', () => {
    renderView()
    const empty = day(3)
    expect(empty).toHaveAttribute('tabindex', '-1')
    expect(empty).not.toHaveAttribute('aria-expanded')
    fireEvent.mouseEnter(empty)
    fireEvent.click(empty)
    expect(screen.queryByText(/눌러서 고정/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '미리보기 닫기' })).not.toBeInTheDocument()

    expect(day(16)).not.toHaveAttribute('tabindex')
  })

  it('범례는 태스크·구글 캘린더 두 네모를 보인다', () => {
    const { container } = renderView()
    const legend = container.querySelector('.cal-legend')
    expect(legend).toHaveTextContent('태스크')
    expect(legend).toHaveTextContent('구글 캘린더')
    expect(legend.querySelector('i.bg-primary')).toBeInTheDocument()
    expect(legend.querySelector('i.gcal-dot')).toBeInTheDocument()
  })
})

describe('CalendarView 미리보기·고정', () => {
  it('hover하면 "· 눌러서 고정" 미리보기를 보이고 떠나면 닫는다', () => {
    renderView()
    fireEvent.mouseEnter(day(16))
    const peek = screen.getByRole('tooltip')
    expect(peek).toHaveClass('px-pop', 'cal-pop')
    expect(peek).toHaveAttribute('data-peek')
    expect(within(peek).getByText('12월 16일(수)')).toBeInTheDocument()
    expect(within(peek).getByText('· 눌러서 고정')).toHaveClass('text-sub')
    expect(within(peek).getByText('보고서 마감')).toBeInTheDocument()
    expect(within(peek).getByText('마감 18:00')).toBeInTheDocument()
    expect(within(peek).getByText('주간 회의')).toBeInTheDocument()
    expect(within(peek).getByText('10:00 ~ 11:00')).toBeInTheDocument()
    expect(within(peek).queryByRole('button')).not.toBeInTheDocument()

    fireEvent.mouseLeave(day(16))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('키보드 focus도 미리보기를 열고 blur하면 닫는다', () => {
    renderView()
    fireEvent.focus(day(16))
    expect(screen.getByRole('tooltip')).toHaveTextContent('눌러서 고정')
    expect(day(16)).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id)
    fireEvent.blur(day(16))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('누르면 고정하고 Escape로 닫는다', () => {
    renderView()
    fireEvent.click(day(16))
    expect(day(16)).toHaveAttribute('aria-expanded', 'true')
    const pinned = screen.getByRole('group', { name: '12월 16일 일정' })
    expect(pinned).not.toHaveAttribute('data-peek')
    expect(within(pinned).queryByText('· 눌러서 고정')).not.toBeInTheDocument()
    const close = within(pinned).getByRole('button', { name: '미리보기 닫기' })
    expect(close).toHaveTextContent(/^닫기$/)
    expect(close).toHaveClass('px-hit', 'text-sub')

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: '12월 16일 일정' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(day(16)).toHaveAttribute('aria-expanded', 'false')
  })

  it('다시 누르거나 닫기·바깥 클릭으로 닫는다', () => {
    renderView()
    fireEvent.click(day(16))
    fireEvent.click(day(16))
    expect(screen.queryByRole('group', { name: '12월 16일 일정' })).not.toBeInTheDocument()

    fireEvent.click(day(16))
    const close = screen.getByRole('button', { name: '미리보기 닫기' })
    close.focus()
    fireEvent.click(close)
    expect(screen.queryByRole('group', { name: '12월 16일 일정' })).not.toBeInTheDocument()
    // 상자 안 포커스는 날짜로 돌아가고, 돌아간 포커스가 미리보기를 다시 열지 않는다
    expect(day(16)).toHaveFocus()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.click(day(16))
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('group', { name: '12월 16일 일정' })).not.toBeInTheDocument()
  })

  it('고정한 동안 다른 날 hover는 미리보기를 띄우지 않는다', () => {
    renderView({ tasks: [TASK, { taskId: 2, title: '운동', deadline: '2026-12-20T07:00:00' }] })
    fireEvent.click(day(16))
    fireEvent.mouseEnter(day(20))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: '12월 16일 일정' })).toBeInTheDocument()
  })

  it('정렬은 요일 열을 따른다: 0·1열 왼쪽, 5·6열 오른쪽, 그 외 가운데', () => {
    renderView({
      tasks: [
        { taskId: 1, title: '일요일', deadline: '2026-12-13T09:00:00' },
        { taskId: 2, title: '목요일', deadline: '2026-12-17T09:00:00' },
        { taskId: 3, title: '토요일', deadline: '2026-12-19T09:00:00' },
      ],
      events: [],
    })
    const alignOf = (d) => {
      fireEvent.mouseEnter(day(d))
      const value = screen.getByRole('tooltip').getAttribute('data-align')
      fireEvent.mouseLeave(day(d))
      return value
    }
    expect(alignOf(13)).toBe('start')
    expect(alignOf(17)).toBe('center')
    expect(alignOf(19)).toBe('end')
  })

  it('달을 넘기면 고정을 푼다', () => {
    const { rerender, onNextMonth, onImport } = renderView()
    fireEvent.click(day(16))
    fireEvent.click(screen.getByRole('button', { name: '다음 달' }))
    rerender(
      <CalendarView year={2027} month={0} today={TODAY} tasks={[]} events={[]} onPrevMonth={vi.fn()} onNextMonth={onNextMonth} onImport={onImport} />,
    )
    rerender(
      <CalendarView year={2026} month={11} today={TODAY} tasks={[TASK]} events={[EVENT]} onPrevMonth={vi.fn()} onNextMonth={onNextMonth} onImport={onImport} />,
    )
    expect(screen.queryByRole('group', { name: '12월 16일 일정' })).not.toBeInTheDocument()
  })
})

describe('CalendarView 상자 자리', () => {
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top })
  let popRect
  const BOUND = rect(100, 0, 400, 600)
  const CELL = rect(300, 400, 28, 26)

  function stubLayout() {
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1280 })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function measure() {
      if (this.matches('[data-pop-bound]')) return BOUND
      if (this.classList.contains('cal-pop')) return popRect
      if (this.classList.contains('cal-cell')) return CELL
      return rect(0, 0, 0, 0)
    })
  }

  afterEach(() => { delete document.documentElement.clientWidth })

  const renderBounded = () => render(
    <div data-pop-bound>
      <CalendarView year={2026} month={11} today={TODAY} tasks={[TASK]} events={[EVENT]} />
    </div>,
  )

  it('[data-pop-bound] 안에서는 상자를 그 가장자리 8px 안으로 민다', () => {
    stubLayout()
    popRect = rect(300, 432, 244, 90)
    renderBounded()
    fireEvent.mouseEnter(day(16))
    const pop = screen.getByRole('tooltip')
    expect(pop.style.getPropertyValue('--pop-shift')).toBe('-52px')
    expect(pop).not.toHaveAttribute('data-above')
  })

  it('[data-pop-bound] 아래로 넘치면 날짜 위로 연다', () => {
    stubLayout()
    popRect = rect(120, 432, 244, 200)
    renderBounded()
    fireEvent.click(day(16))
    const pop = screen.getByRole('group', { name: '12월 16일 일정' })
    expect(pop).toHaveAttribute('data-above')
    expect(pop.style.getPropertyValue('--pop-shift')).toBe('0px')
  })

  it('경계가 없으면(대시보드) 화면 가로만 보고 위로 열지 않는다', () => {
    stubLayout()
    popRect = rect(1100, 432, 244, 900)
    renderView()
    fireEvent.mouseEnter(day(16))
    const pop = screen.getByRole('tooltip')
    expect(pop.style.getPropertyValue('--pop-shift')).toBe('-72px')
    expect(pop).not.toHaveAttribute('data-above')
  })
})

describe('CalendarView 가져오기 버튼', () => {
  const importButton = () => within(screen.getByRole('group', { name: '12월 16일 일정' }))
    .getByRole('button', { name: /태스크로|가져오는/ })

  it('idle: "+ 태스크로 가져오기"를 누르면 onImport(event)를 한 번 부른다', () => {
    const { onImport } = renderView({ importStateOf: () => 'idle' })
    fireEvent.click(day(16))
    const button = importButton()
    expect(button).toHaveTextContent('+ 태스크로 가져오기')
    expect(button).toHaveClass('px-hit', 'font-galmuri', 'text-primary')
    expect(button).toBeEnabled()
    fireEvent.click(button)
    expect(onImport).toHaveBeenCalledTimes(1)
    expect(onImport).toHaveBeenCalledWith(EVENT)
  })

  it('busy: "가져오는 중…"이고 disabled다', () => {
    const { onImport } = renderView({ importStateOf: () => 'busy' })
    fireEvent.click(day(16))
    const button = importButton()
    expect(button).toHaveTextContent('가져오는 중…')
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(onImport).not.toHaveBeenCalled()
  })

  it('done: 체크 그림 + "태스크로 가져왔어요", disabled, text-sub이고 눌러도 부르지 않는다', () => {
    const { onImport } = renderView({ importStateOf: () => 'done' })
    fireEvent.click(day(16))
    const button = importButton()
    expect(button).toHaveTextContent(/^태스크로 가져왔어요$/)
    expect(button.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument()
    expect(button).toBeDisabled()
    expect(button).toHaveClass('text-sub')
    expect(button).not.toHaveClass('text-primary')
    fireEvent.click(button)
    expect(onImport).not.toHaveBeenCalled()
  })

  it('가져오기를 누르면 포커스를 상자에 붙잡되 화면은 스크롤하지 않는다', () => {
    const { onImport } = renderView({ importStateOf: () => 'idle' })
    fireEvent.click(day(16))
    const group = screen.getByRole('group', { name: '12월 16일 일정' })
    const focusSpy = vi.spyOn(group, 'focus')
    const button = importButton()
    button.focus()
    fireEvent.click(button)
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
    expect(group).toHaveFocus()
    expect(onImport).toHaveBeenCalledTimes(1)
  })

  it('가져오기 버튼은 일정 제목으로 설명된다', () => {
    renderView({ importStateOf: () => 'idle' })
    fireEvent.click(day(16))
    expect(importButton()).toHaveAccessibleDescription('주간 회의')
  })
})

describe('달력 스타일', () => {
  const stylesheet = postcss.parse(readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8'))

  function declarationsFor(selector) {
    const rules = []
    stylesheet.walkRules((rule) => {
      if (rule.parent?.type === 'atrule' && rule.parent.name === 'media') return
      if (rule.selectors.includes(selector)) rules.push(rule)
    })
    expect(rules.length, `${selector} 규칙`).toBeGreaterThan(0)
    return Object.assign({}, ...rules.map((rule) => Object.fromEntries(
      rule.nodes.filter((node) => node.type === 'decl').map(({ prop, value }) => [prop, value]),
    )))
  }

  it('머리 띠·격자·칸·점은 시안 값을 쓴다', () => {
    expect(declarationsFor('.cal-strip')).toMatchObject({ 'justify-content': 'space-between', padding: '0 10px' })
    expect(declarationsFor('.cal-grid')).toMatchObject({ display: 'grid', 'grid-template-columns': 'repeat(7, minmax(0, 1fr))', 'padding-top': '6px' })
    expect(declarationsFor('.cal-dow')).toMatchObject({ 'padding-bottom': '4px' })
    expect(declarationsFor('.cal-day')).toMatchObject({ height: '26px' })
    expect(declarationsFor('.cal-day[data-today]')).toMatchObject({ 'box-shadow': 'inset 0 0 0 2px var(--accent-fill)' })
    expect(declarationsFor('.cal-dots')).toMatchObject({ bottom: '1px', gap: '2px' })
    expect(declarationsFor('.cal-dots > i')).toMatchObject({ width: '4px', height: '4px' })
  })

  it('팝오버는 244px, 미리보기는 pointer-events: none이다', () => {
    expect(declarationsFor('.cal-pop')).toMatchObject({ width: '244px' })
    expect(declarationsFor('.cal-pop[data-above]')).toMatchObject({ top: 'auto', bottom: 'calc(100% + 6px)' })
    expect(declarationsFor('.cal-pop[data-peek]')).toMatchObject({ 'pointer-events': 'none' })
    expect(declarationsFor('.cal-item > i')).toMatchObject({ width: '6px', height: '6px' })
  })

  it('범례는 위 10px 가운데, 6px 네모다', () => {
    expect(declarationsFor('.cal-legend')).toMatchObject({ 'justify-content': 'center', 'margin-top': '10px' })
    expect(declarationsFor('.cal-legend i')).toMatchObject({ width: '6px', height: '6px' })
  })
})
