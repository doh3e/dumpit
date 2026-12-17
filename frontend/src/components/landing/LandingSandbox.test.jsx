// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CAT_DUOTONE } from '../../assets/pixel/icons.generated'
import LandingSandbox from './LandingSandbox'
import { DEMO_DUMP_TEXT } from './sandboxData'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../services/api', () => ({ default: api, API_BASE_URL: '' }))

// 시안의 "오늘" = 2026-09-14(월) 15:12
const NOW = new Date(2026, 8, 14, 15, 12)
const ADD_PREFIX = /^태스크에 추가/

function setReducedMotion(reduce) {
  window.matchMedia = vi.fn((query) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }))
}

function stepButton(n) {
  return screen.getByRole('button', { name: ['', '1단계 브레인덤프', '2단계 AI 정리', '3단계 오늘 하루'][n] })
}

function openResult() {
  const view = render(<LandingSandbox now={NOW} />)
  fireEvent.click(stepButton(2))
  return view
}

const logLines = () => screen.getAllByRole('listitem').map((li) => li.textContent)
// React가 0ms 작업을 하나 예약한다 — 체험판이 남긴 타이머만 세려고 먼저 흘려보낸다
const pendingTimers = () => {
  act(() => { vi.advanceTimersByTime(0) })
  return vi.getTimerCount()
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete window.matchMedia
})

describe('LandingSandbox 단계 버튼', () => {
  it('숫자 배지 + 이름이고 이름은 "n단계 …"다. 처음엔 1단계가 눌려 있다', () => {
    render(<LandingSandbox now={NOW} />)
    expect(stepButton(1)).toHaveAttribute('aria-pressed', 'true')
    expect(stepButton(2)).toHaveAttribute('aria-pressed', 'false')
    expect(stepButton(3)).toHaveAttribute('aria-pressed', 'false')
    expect(stepButton(1)).toHaveTextContent('1브레인덤프')
    expect(stepButton(1).textContent).not.toMatch(/[①②③]/)
    expect(screen.getByText('덤핏 체험')).toBeInTheDocument()
  })

  it("단계 이름에 '브레인덤프'가 있고 '쏟아내기'가 없다", () => {
    const { container } = render(<LandingSandbox now={NOW} />)
    const steps = screen.getByRole('group', { name: '체험 단계' })
    expect(steps).toHaveTextContent('브레인덤프')
    expect(screen.getByRole('group', { name: '1단계 브레인덤프' })).toBeInTheDocument()
    expect(container.textContent).not.toContain('쏟아내기')
    for (const el of container.querySelectorAll('[aria-label]')) expect(el.getAttribute('aria-label')).not.toContain('쏟아내기')
  })
})

describe('① 브레인덤프', () => {
  it('예시 글은 읽기 전용이다(입력칸 없음)', () => {
    render(<LandingSandbox now={NOW} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText(DEMO_DUMP_TEXT)).toHaveClass('select-none')
    expect(screen.getByText('입력 예시', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('순서나 형식을 맞추지 않고 적어도 돼요.')).toBeInTheDocument()
  })

  it('번호 1 설명을 열고 Escape로 닫는다', () => {
    render(<LandingSandbox now={NOW} />)
    const hot = screen.getByRole('button', { name: '설명 1: 브레인덤프' })
    fireEvent.click(hot)
    expect(hot).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('할 일·약속·하고 싶은 일을 섞어서 줄글로 적으면 돼요. 정리는 덤핏이 해요.')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(hot).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('처리 과정', () => {
  it('90ms마다 한 칸, 0·5·10·15칸째에 줄 하나, 22틱 뒤 ②로 넘어간다', () => {
    vi.useFakeTimers()
    render(<LandingSandbox now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: 'AI로 정리하기' }))

    const bar = screen.getByRole('progressbar', { name: '정리하는 중' })
    expect(bar).toHaveAttribute('aria-valuenow', '0')
    expect(logLines()).toEqual(['문장을 나누는 중…'])
    expect(stepButton(2)).toHaveAttribute('aria-pressed', 'true')

    act(() => { vi.advanceTimersByTime(90 * 5) })
    expect(bar).toHaveAttribute('aria-valuenow', '5')
    expect(logLines()).toEqual(['문장을 나누는 중…', '할 일 6개를 찾았어요'])

    act(() => { vi.advanceTimersByTime(90 * 15) })
    expect(bar).toHaveAttribute('aria-valuenow', '20')
    expect(logLines()).toEqual(['문장을 나누는 중…', '할 일 6개를 찾았어요', '마감과 걸리는 시간을 붙였어요', '급한 순서로 줄 세웠어요'])

    act(() => { vi.advanceTimersByTime(90) })
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(90) })
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.getByText('찾아낸 할 일 6개')).toBeInTheDocument()
    expect(stepButton(2)).toHaveAttribute('aria-pressed', 'true')
    expect(stepButton(1)).toHaveAttribute('data-past')
  })

  it('reduced motion이면 10ms마다 한 칸이다', () => {
    setReducedMotion(true)
    vi.useFakeTimers()
    render(<LandingSandbox now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: 'AI로 정리하기' }))
    act(() => { vi.advanceTimersByTime(10 * 5) })
    expect(logLines()).toHaveLength(2)
    act(() => { vi.advanceTimersByTime(10 * 17) })
    expect(screen.getByText('찾아낸 할 일 6개')).toBeInTheDocument()
  })

  it('처리 중 1단계를 누르면 타이머를 지우고 ①로 돌아간다', () => {
    vi.useFakeTimers()
    render(<LandingSandbox now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: 'AI로 정리하기' }))
    expect(pendingTimers()).toBe(1)
    fireEvent.click(stepButton(1))
    expect(pendingTimers()).toBe(0)
    act(() => { vi.advanceTimersByTime(90 * 30) })
    expect(screen.getByText(DEMO_DUMP_TEXT)).toBeInTheDocument()
    expect(stepButton(1)).toHaveAttribute('aria-pressed', 'true')
  })

  it('처리 중에 언마운트하면 타이머가 남지 않는다', () => {
    vi.useFakeTimers()
    const { unmount } = render(<LandingSandbox now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: 'AI로 정리하기' }))
    act(() => { vi.advanceTimersByTime(90 * 7) })
    expect(pendingTimers()).toBe(1)
    unmount()
    expect(pendingTimers()).toBe(0)
  })

  it('② 결과가 나오는 중에 언마운트해도 행 타이머가 남지 않는다', () => {
    vi.useFakeTimers()
    const { unmount } = openResult()
    expect(pendingTimers()).toBeGreaterThan(0)
    unmount()
    expect(pendingTimers()).toBe(0)
  })

  it('처리 중 ①로 돌아갔다가 다시 돌리면 처음부터 한 번만 센다', () => {
    vi.useFakeTimers()
    render(<LandingSandbox now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: 'AI로 정리하기' }))
    act(() => { vi.advanceTimersByTime(90 * 7) })
    fireEvent.click(stepButton(1))
    fireEvent.click(screen.getByRole('button', { name: 'AI로 정리하기' }))

    const bar = screen.getByRole('progressbar', { name: '정리하는 중' })
    expect(bar).toHaveAttribute('aria-valuenow', '0')
    expect(logLines()).toEqual(['문장을 나누는 중…'])
    expect(pendingTimers()).toBe(1)
    act(() => { vi.advanceTimersByTime(90) })
    expect(bar).toHaveAttribute('aria-valuenow', '1')
  })
})

describe('② AI 정리', () => {
  it('행은 급한 순서이고 카테고리·제목·마감·분을 보인다', () => {
    const { container } = openResult()
    const rows = [...container.querySelectorAll('.sbx-tr')]
    expect(rows.map((r) => within(r).getByRole('checkbox').getAttribute('aria-label'))).toEqual([
      '발표 자료 만들기 추가', '헬스장 가기 추가', '도서관 책 반납 추가', '팀 회의 추가', '엄마 생신 선물 사기 추가', '기타 배워 보기 추가',
    ])
    expect(rows[0]).toHaveTextContent('업무발표 자료 만들기오늘 18:0090분')
    expect(rows[3]).toHaveTextContent('업무팀 회의내일 10:0060분')
    expect(rows[4]).toHaveTextContent('기타엄마 생신 선물 사기9/18(금) 18:0030분')
    expect(rows[5]).toHaveTextContent('취미기타 배워 보기언젠가30분')
    expect(rows.slice(1).every((r) => r.classList.contains('px-dots'))).toBe(true)
    expect(rows[0]).not.toHaveClass('px-dots')
    expect(screen.getByText('적은 글')).toBeInTheDocument()
    expect(screen.getByText('항목에 올리면 원문의 근거 부분이 표시돼요.')).toBeInTheDocument()
  })

  it('체크를 풀면 개수가 줄고 0개면 추가 버튼이 꺼진다', () => {
    const { container } = openResult()
    const add = screen.getByRole('button', { name: ADD_PREFIX })
    expect(add).toHaveTextContent('태스크에 추가 (6)')
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes.every((b) => b.getAttribute('aria-checked') === 'true')).toBe(true)

    fireEvent.click(boxes[0])
    expect(boxes[0]).toHaveAttribute('aria-checked', 'false')
    expect(container.querySelector('.sbx-tr')).toHaveAttribute('data-off')
    expect(add).toHaveTextContent('태스크에 추가 (5)')
    expect(add).toBeEnabled()

    boxes.slice(1).forEach((b) => fireEvent.click(b))
    expect(add).toHaveTextContent('태스크에 추가 (0)')
    expect(add).toBeDisabled()
  })

  it('고른 상태는 단계를 오가도 남는다', () => {
    openResult()
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    fireEvent.click(stepButton(1))
    fireEvent.click(stepButton(2))
    expect(screen.getByRole('button', { name: ADD_PREFIX })).toHaveTextContent('(5)')
  })

  it('행에 포커스·마우스가 오면 원문 조각을 카테고리 색으로 강조한다', () => {
    const { container } = openResult()
    const part = screen.getByText('오늘 6시까지 발표 자료 끝내야 함.')
    const row = container.querySelector('.sbx-tr')
    const box = within(row).getByRole('checkbox')
    expect(part).not.toHaveClass('sbx-hl')

    act(() => { box.focus() })
    expect(part).toHaveClass('sbx-hl')
    expect(part.style.getPropertyValue('--sbx-c')).toBe(CAT_DUOTONE.work.line)
    expect(row).toHaveAttribute('data-active')
    act(() => { box.blur() })
    expect(part).not.toHaveClass('sbx-hl')
    expect(row).not.toHaveAttribute('data-active')

    fireEvent.mouseEnter(row)
    expect(part).toHaveClass('sbx-hl')
    fireEvent.mouseLeave(row)
    expect(part).not.toHaveClass('sbx-hl')
  })

  it('행은 160ms 간격으로 나타난다', () => {
    vi.useFakeTimers()
    const { container } = openResult()
    const shown = () => container.querySelectorAll('.sbx-tr[data-show]').length
    act(() => { vi.advanceTimersByTime(0) })
    expect(shown()).toBe(1)
    act(() => { vi.advanceTimersByTime(160) })
    expect(shown()).toBe(2)
    act(() => { vi.advanceTimersByTime(160 * 4) })
    expect(shown()).toBe(6)
  })

  it('reduced motion이면 행이 바로 다 보인다', () => {
    setReducedMotion(true)
    const { container } = openResult()
    expect(container.querySelectorAll('.sbx-tr[data-show]')).toHaveLength(6)
  })

  it('번호 2 설명을 열고 닫는다', () => {
    openResult()
    const hot = screen.getByRole('button', { name: '설명 2: AI 정리' })
    fireEvent.click(hot)
    expect(screen.getByText('문장에서 할 일만 골라 종류·마감·걸리는 시간을 붙이고, 급한 순서로 줄 세워요.')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(hot).toHaveAttribute('aria-expanded', 'false')
  })

  it('태스크에 추가를 누르면 ③으로 넘어간다', () => {
    openResult()
    fireEvent.click(screen.getByRole('button', { name: ADD_PREFIX }))
    expect(stepButton(3)).toHaveAttribute('aria-pressed', 'true')
    expect(stepButton(1)).toHaveAttribute('data-past')
    expect(stepButton(2)).toHaveAttribute('data-past')
  })
})

describe('③ 오늘 하루 연결', () => {
  const hero = () => screen.getByRole('region', { name: '지금 할 일' })

  it('②에서 고른 할 일만 ③의 데모 태스크가 되고 포커스는 ③ 화면으로 간다', () => {
    openResult()
    fireEvent.click(screen.getByRole('checkbox', { name: '발표 자료 만들기 추가' }))
    fireEvent.click(screen.getByRole('button', { name: ADD_PREFIX }))

    expect(screen.getByRole('group', { name: '3단계 오늘 하루' })).toHaveFocus()
    expect(within(hero()).getByText('헬스장 가기')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '전부', exact: true }))
    expect(screen.queryByRole('checkbox', { name: '발표 자료 만들기 완료' })).toBeNull()
    expect(screen.getByRole('heading', { name: /^해야 할 일/ })).toHaveTextContent(/^해야 할 일 5$/)
  })

  it('3단계 버튼으로 바로 가면 6개 모두로 시작하고, 주입한 now 기준이다', () => {
    render(<LandingSandbox now={NOW} />)
    fireEvent.click(stepButton(3))
    expect(within(hero()).getByText('발표 자료 만들기')).toBeInTheDocument()
    expect(screen.getByText('낮엔 업무, 저녁엔 개인 일정')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '9월 14일, 할 일 3개' })).toHaveAttribute('aria-current', 'date')
    // 달력 상자는 체험판 창 안에 머문다(CalendarView가 [data-pop-bound] 안으로 민다)
    expect(screen.getByRole('button', { name: '9월 14일, 할 일 3개' }).closest('[data-pop-bound]')).toHaveClass('px-window')
  })

  it('③의 번호 칸 3 설명을 열고 Escape로 닫는다', () => {
    render(<LandingSandbox now={NOW} />)
    fireEvent.click(stepButton(3))
    const three = screen.getByRole('button', { name: '설명 3: 오늘 하루' })
    fireEvent.click(three)
    expect(three).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(three).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('API', () => {
  it('처음부터 ③까지 가서 완료·되돌리기·목록·탭·가져오기를 해도 API를 한 번도 부르지 않는다', async () => {
    vi.useFakeTimers()
    render(<LandingSandbox now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: 'AI로 정리하기' }))
    act(() => { vi.advanceTimersByTime(90 * 22 + 160 * 6) })
    fireEvent.click(screen.getAllByRole('checkbox')[2])
    fireEvent.click(screen.getByRole('button', { name: ADD_PREFIX }))

    fireEvent.click(screen.getByRole('button', { name: '완료하기 지금 할 일' }))
    await act(async () => {})
    act(() => { vi.advanceTimersByTime(550) })
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '헬스장 가기 완료' }))
    fireEvent.click(screen.getByRole('button', { name: '내일', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: '9월 15일, 할 일 1개, 일정 1개' }))
    fireEvent.click(screen.getByRole('button', { name: '+ 태스크로 가져오기' }))
    expect(screen.getByRole('button', { name: '태스크로 가져왔어요' })).toBeDisabled()
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled()
  })
})
