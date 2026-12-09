// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from './DashboardPage'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  refreshCoins: vi.fn(),
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, default: mocks }
})

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { equipments: {} }, refreshCoins: mocks.refreshCoins }),
}))

vi.mock('../services/userSettings', () => ({
  getUserSettings: () => ({ routineStartHour: 9, routineEndHour: 22 }),
  subscribeUserSettings: () => () => {},
}))

const pad2 = (n) => String(n).padStart(2, '0')
// 고정 시각(2026-12-09 10:00) 기준 dayOffset일 뒤 HH:MM — 백엔드 LocalDateTime 모양
function at(dayOffset, hour, minute = 0) {
  const d = new Date(2026, 11, 9 + dayOffset, hour, minute)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(hour)}:${pad2(minute)}:00`
}

const REPORT = {
  taskId: 1, title: '보고서 마감', description: '표 정리\n둘째 줄', category: 'WORK', status: 'TODO',
  deadline: at(0, 18), estimatedMinutes: 25, effectivePriority: 0.5,
}
const GROCERY = { taskId: 2, title: '장보기', category: 'CHORE', status: 'TODO', deadline: at(0, 20), effectivePriority: 0.5 }
const DENTIST = { taskId: 3, title: '치과 예약', category: 'APPOINTMENT', status: 'TODO', deadline: at(1, 9), effectivePriority: 0.5 }
const LAUNDRY = {
  taskId: 4, title: '빨래 널기', category: 'CHORE', status: 'DONE',
  deadline: at(0, 9), completedAt: at(0, 9, 30), coinsGranted: 7,
}

function planningOf({ today = [REPORT, GROCERY], recentDone = [LAUNDRY], nowTask = REPORT, tomorrow = [DENTIST] } = {}) {
  return {
    tasks: [...today, ...tomorrow, ...recentDone],
    sections: { overdue: [], today, tomorrow, next7Days: [], later: [], someday: [], recentDone },
    nowSuggestion: nowTask ? { type: 'TOP_PICK', title: '', task: nowTask } : null,
    focusRecommendations: [],
  }
}

let planningQueue = []
let lastPlanning = null

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function handleGet(url) {
  if (url === '/dashboard/planning') {
    const next = planningQueue.length > 0 ? planningQueue.shift() : { data: lastPlanning }
    if (next instanceof Promise) return next
    if (next.error) return Promise.reject(next.error)
    lastPlanning = next.data
    return Promise.resolve({ data: next.data })
  }
  if (url === '/calendar/events') return Promise.resolve({ data: [] })
  if (url === '/shop/catalog') {
    return Promise.resolve({ data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } })
  }
  return Promise.reject(new Error(`unexpected GET ${url}`))
}

function renderPage(...planning) {
  planningQueue = planning.map((data) => (data instanceof Promise ? data : { data }))
  lastPlanning = planning.find((data) => !(data instanceof Promise)) ?? null
  const announcer = document.createElement('div')
  announcer.id = 'a11y-announcer'
  document.body.appendChild(announcer)
  return render(<MemoryRouter><DashboardPage /></MemoryRouter>)
}

const heroRegion = () => screen.findByRole('region', { name: '지금 할 일' })
const heroCheck = () => screen.getByRole('button', { name: '완료하기 지금 할 일' })

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0))
  mocks.get.mockReset().mockImplementation(handleGet)
  mocks.post.mockReset().mockResolvedValue({ data: {} })
  mocks.patch.mockReset()
  mocks.put.mockReset()
  mocks.delete.mockReset().mockResolvedValue({ data: {} })
  mocks.refreshCoins.mockReset()
  window.dispatchEvent(new Event('dumpit:catalog-updated'))
})

afterEach(() => {
  cleanup()
  document.getElementById('a11y-announcer')?.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function expectInOrder(...elements) {
  for (let i = 1; i < elements.length; i += 1) {
    expect(
      elements[i - 1].compareDocumentPosition(elements[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
      `${i - 1}번째 뒤에 ${i}번째가 와야 한다`,
    ).toBeTruthy()
  }
}

describe('DashboardPage', () => {
  it('§4.1 순서: 하루 제목 → 히어로 → 궤도선 → 해야 할 일 → 탭 → 목록 → 오늘 끝낸 일 → 달력', async () => {
    const { container } = renderPage(planningOf())
    const hero = await heroRegion()

    const h1 = screen.getByRole('heading', { level: 1, name: '대시보드' })
    expect(h1).toHaveClass('sr-only')
    const dayTitle = container.querySelector('.day-title')
    expect(dayTitle).toHaveTextContent('종일 집안일 하는 하루')
    const orbit = screen.getByRole('group', { name: '활동 시간 9시부터 22시까지' })
    const listHeading = screen.getByRole('heading', { level: 2, name: /^해야 할 일/ })
    const add = screen.getByRole('button', { name: '태스크 추가' })
    const tabs = screen.getByRole('group', { name: '할 일 날짜 필터' })
    const firstRow = screen.getByRole('checkbox', { name: '보고서 마감 완료' })
    const doneToggle = screen.getByRole('button', { name: '오늘 끝낸 일 1개 보기' })
    const calendarHeading = screen.getByRole('heading', { level: 2, name: '달력' })
    const calendarDay = await screen.findByRole('button', { name: /^12월 9일/ })

    expectInOrder(h1, dayTitle, hero, orbit, listHeading, add, tabs, firstRow, doneToggle, calendarHeading, calendarDay)
    // "+ 태스크 추가"는 "해야 할 일" 머리줄 오른쪽이다
    expect(listHeading.parentElement).toContainElement(add)
    expect(add).toHaveClass('px-btn')

    // F19 안정 선택자
    expect(screen.getByTestId('dashboard-hero')).toContainElement(hero)
    expect(screen.getByTestId('dashboard-orbit')).toContainElement(orbit)
    expect(screen.getByTestId('dashboard-tasks')).toContainElement(tabs)
    expect(screen.getByTestId('dashboard-calendar')).toContainElement(calendarDay)

    // 본문에 뽀모도로는 없다
    expect(container).not.toHaveTextContent('뽀모도로')
  })

  it('히어로는 마감·설명 첫 줄을 보이고 궤도선에 오늘 마감(끝낸 일 포함) 점을 찍는다', async () => {
    renderPage(planningOf())
    const hero = await heroRegion()
    expect(within(hero).getByText('보고서 마감')).toBeInTheDocument()
    expect(within(hero).getByText('18:00 마감')).toBeInTheDocument()
    expect(within(hero).getByText('표 정리')).toBeInTheDocument()
    expect(within(hero).queryByText(/둘째 줄/)).not.toBeInTheDocument()

    const orbit = screen.getByRole('group', { name: /^활동 시간/ })
    expect(within(orbit).getByRole('button', { name: '보고서 마감, 18:00 마감, 25분 소요' })).toBeInTheDocument()
    expect(within(orbit).getByRole('button', { name: '장보기, 20:00 마감' })).toBeInTheDocument()
    expect(within(orbit).getByRole('button', { name: '빨래 널기, 09:00 마감, 끝냄' })).toBeInTheDocument()
    expect(within(orbit).queryByRole('button', { name: /치과 예약/ })).not.toBeInTheDocument()
  })

  it('오늘 할 일을 다 끝내면 히어로가 완주 상태이고 다음 할 일을 formatDueLabel로 알린다', async () => {
    const done = (task) => ({ ...task, status: 'DONE', completedAt: at(0, 9, 40) })
    renderPage(planningOf({ today: [done(REPORT), done(GROCERY)], nowTask: null }))
    const hero = await heroRegion()
    expect(within(hero).getByText('오늘 할 일을 완주했어요')).toBeInTheDocument()
    expect(within(hero).getByText('다음은 내일 09:00 치과 예약')).toBeInTheDocument()
    expect(within(hero).queryByRole('button')).not.toBeInTheDocument()
  })

  it('다음 할 일이 없으면 "남은 할 일이 없어요"', async () => {
    renderPage(planningOf({ today: [], tomorrow: [], recentDone: [], nowTask: null }))
    const hero = await heroRegion()
    expect(within(hero).getByText('지금 할 일이 없어요')).toBeInTheDocument()
    expect(within(hero).getByText('남은 할 일이 없어요')).toBeInTheDocument()
  })

  it('히어로 완료 → PATCH DONE → 되돌리기 → PATCH TODO, 되돌린 뒤 포커스는 히어로 체크', async () => {
    const afterDone = planningOf({
      today: [GROCERY], recentDone: [LAUNDRY, { ...REPORT, status: 'DONE', completedAt: at(0, 10), coinsGranted: 3 }], nowTask: GROCERY,
    })
    renderPage(planningOf(), afterDone, planningOf())
    mocks.patch
      .mockResolvedValueOnce({ data: { ...REPORT, status: 'DONE', coinsGranted: 3 } })
      .mockResolvedValueOnce({ data: { ...REPORT, status: 'TODO', coinsGranted: 0 } })
    await heroRegion()

    fireEvent.click(heroCheck())
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/tasks/1', { status: 'DONE' }))

    const undo = await screen.findByRole('button', { name: '되돌리기' })
    const toast = undo.closest('.undo-toast')
    expect(toast).toHaveTextContent('"보고서 마감" 완료')
    // 되돌리기 알림은 히어로 바로 뒤(키보드 순서), 궤도선 앞이다
    expectInOrder(screen.getByTestId('dashboard-hero'), toast, screen.getByTestId('dashboard-orbit'))
    // 늘 떠 있는 알림 영역으로 한 번 읽힌다 — 알림 자체는 live region이 아니다
    expect(toast).not.toHaveAttribute('role', 'status')
    await waitFor(() => expect(document.getElementById('a11y-announcer')).toHaveTextContent('"보고서 마감" 완료'))
    expect(document.querySelector('.coin-pop')).toHaveTextContent('+3')

    // 체크 연출(550ms) 뒤 다음 할 일
    await waitFor(() => expect(within(screen.getByTestId('dashboard-hero')).getByText('장보기')).toBeInTheDocument(), { timeout: 2000 })

    fireEvent.click(undo)
    await waitFor(() => expect(mocks.patch).toHaveBeenLastCalledWith('/tasks/1', { status: 'TODO' }))
    expect(screen.queryByRole('button', { name: '되돌리기' })).not.toBeInTheDocument()
    // 되돌린 금액은 완료 응답의 coinsGranted(3)이다
    await waitFor(() => expect([...document.querySelectorAll('.coin-pop')].map((el) => el.textContent)).toContain('-3'))
    await waitFor(() => expect(within(screen.getByTestId('dashboard-hero')).getByText('보고서 마감')).toBeInTheDocument())
    await waitFor(() => expect(heroCheck()).toHaveFocus())
  })

  it('히어로 완료는 다시 불러오기가 끝난 뒤에야 끝나고, PATCH 실패면 바로 원래대로 돌아간다', async () => {
    const refetch = deferred()
    renderPage(planningOf(), refetch.promise)
    mocks.patch.mockResolvedValueOnce({ data: { ...REPORT, status: 'DONE', coinsGranted: 3 } })
    const hero = await heroRegion()

    fireEvent.click(heroCheck())
    await waitFor(() => expect(mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning')).toHaveLength(2))
    expect(hero).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByRole('button', { name: '되돌리기' })).not.toBeInTheDocument()

    await act(async () => { refetch.resolve({ data: planningOf({ today: [GROCERY], nowTask: GROCERY }) }) })
    expect(await screen.findByRole('button', { name: '되돌리기' })).toBeInTheDocument()

    cleanup()
    document.getElementById('a11y-announcer')?.remove()
    mocks.patch.mockReset().mockRejectedValueOnce({ response: { status: 500, data: { error: '서버 오류' } } })
    renderPage(planningOf())
    const again = await heroRegion()
    fireEvent.click(heroCheck())
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(again).not.toHaveAttribute('aria-busy'))
    expect(within(again).getByTestId('big-check-box')).toHaveAttribute('data-state', 'rest')
    expect(screen.queryByRole('button', { name: '되돌리기' })).not.toBeInTheDocument()
  })

  it('브레인덤프 링크·태스크 전체 보기 버튼·옛 달력 부제가 없다', async () => {
    const { container } = renderPage(planningOf())
    await heroRegion()
    expect(screen.queryByRole('link', { name: '브레인덤프' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /태스크 전체 보기|크게 보기/ })).not.toBeInTheDocument()
    expect(container).not.toHaveTextContent('날짜를 클릭해서')
    expect(container).not.toHaveTextContent('오늘의 할 일을 확인하고')
  })

  it('목록 체크는 완료 응답 지급액만큼, 체크 해제는 지급액만큼 음수 코인 튀김', async () => {
    renderPage(planningOf())
    await heroRegion()
    mocks.patch.mockResolvedValueOnce({ data: { ...LAUNDRY, status: 'TODO', coinsGranted: 0 } })

    fireEvent.click(screen.getByRole('button', { name: '오늘 끝낸 일 1개 보기' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '빨래 널기 완료' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/tasks/4', { status: 'TODO' }))
    await waitFor(() => expect(document.querySelector('.coin-pop')).toHaveTextContent('-7'))
  })

  it('목록 체크 연타는 PATCH 한 번이다', async () => {
    renderPage(planningOf())
    await heroRegion()
    const pending = deferred()
    mocks.patch.mockReturnValueOnce(pending.promise)
    const box = screen.getByRole('checkbox', { name: '장보기 완료' })
    fireEvent.click(box)
    fireEvent.click(box)
    await act(async () => { pending.resolve({ data: { ...GROCERY, status: 'DONE', coinsGranted: 30 } }) })
    expect(mocks.patch).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(document.querySelectorAll('.coin-pop')).toHaveLength(1))
  })

  it('다시 불러오기가 실패해도 목록·달력을 그대로 둔다(달력 인스턴스 하나)', async () => {
    renderPage(planningOf())
    await heroRegion()
    const calendar = screen.getByTestId('dashboard-calendar')
    planningQueue.push({ error: new Error('network') })
    await act(async () => { window.dispatchEvent(new CustomEvent('dumpit:tasks-updated')) })
    await waitFor(() => expect(mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning')).toHaveLength(2))
    expect(screen.queryByText('할 일을 불러오지 못했어요')).not.toBeInTheDocument()
    expect(screen.getByTestId('dashboard-calendar')).toBe(calendar)
    expect(screen.getByRole('checkbox', { name: '보고서 마감 완료' })).toBeInTheDocument()
  })

  it('처음 불러오기 실패는 상자 없는 글자로 알린다', async () => {
    planningQueue = []
    mocks.get.mockImplementation((url) => (url === '/dashboard/planning' ? Promise.reject(new Error('down')) : handleGet(url)))
    render(<MemoryRouter><DashboardPage /></MemoryRouter>)
    const message = await screen.findByText('할 일을 불러오지 못했어요')
    expect(message).toHaveClass('text-sub')
    expect(message.closest('.surface-refined')).not.toBeInTheDocument()
  })

  it('스티커는 {taskId, stickerCode}만 지금 목록 항목에 합치고, 실패하면 스티커만 되돌린다(열린 모달도 같이)', async () => {
    const renamed = { ...REPORT, title: '보고서 최종 마감' }
    renderPage(planningOf(), planningOf({ today: [renamed, GROCERY], nowTask: renamed }))
    await heroRegion()
    const sticker = deferred()
    mocks.put.mockReturnValueOnce(sticker.promise)

    const row = screen.getByRole('checkbox', { name: '보고서 마감 완료' }).closest('.task-row')
    fireEvent.click(within(row).getByRole('button', { name: '수정' }))
    const dialog = screen.getByRole('dialog', { name: '일정 수정' })

    // 모달이 열린 동안 목록이 새로 불러와져 제목이 바뀐다
    await act(async () => { window.dispatchEvent(new CustomEvent('dumpit:tasks-updated')) })
    await screen.findByRole('checkbox', { name: '보고서 최종 마감 완료' })

    fireEvent.click(within(dialog).getByRole('button', { name: '스티커 붙이기' }))
    fireEvent.click(await within(dialog).findByRole('button', { name: '별' }))
    expect(mocks.put).toHaveBeenCalledWith('/tasks/1/sticker', { code: 'sticker.star' })

    // 낙관 반영: 열린 모달 트리거와 목록 행 모두 별, 행 제목은 새 제목 그대로
    expect(within(dialog).getByRole('button', { name: '부착된 스티커: 별' })).toBeInTheDocument()
    const renamedRow = screen.getByRole('checkbox', { name: '보고서 최종 마감 완료' }).closest('.task-row')
    expect(within(renamedRow).getByRole('img', { name: '별' })).toBeInTheDocument()

    await act(async () => { sticker.reject({ response: { status: 500, data: {} } }) })
    expect(within(dialog).getByRole('button', { name: '스티커 붙이기' })).toBeInTheDocument()
    const rolledBack = screen.getByRole('checkbox', { name: '보고서 최종 마감 완료' }).closest('.task-row')
    expect(within(rolledBack).queryByRole('img', { name: '별' })).not.toBeInTheDocument()
  })
})
