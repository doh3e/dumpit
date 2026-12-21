// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from './DashboardPage'
import { TOAST_EVENT } from '../services/notifyToast'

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

function planningOf({
  overdue = [], today = [REPORT, GROCERY], recentDone = [LAUNDRY], nowTask = REPORT, tomorrow = [DENTIST], suggestion,
} = {}) {
  return {
    tasks: [...overdue, ...today, ...tomorrow, ...recentDone],
    sections: { overdue, today, tomorrow, next7Days: [], later: [], someday: [], recentDone },
    nowSuggestion: suggestion !== undefined ? suggestion : nowTask ? { type: 'TOP_PICK', title: '', task: nowTask } : null,
    focusRecommendations: [],
  }
}

// 활동시간 밖이면 서버는 할 일 없이 SLEEP만 보낸다(TaskPlanningServiceImpl.nowSuggestion)
const SLEEP = { type: 'SLEEP', title: '아직 안 주무시는 거 아니죠?', task: null }

let planningQueue = []
let lastPlanning = null
let calendarEvents = []
let toasts = []
const collectToast = (event) => toasts.push(event.detail.message)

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
  if (url === '/calendar/events') return Promise.resolve({ data: calendarEvents })
  if (url === '/shop/catalog') {
    return Promise.resolve({ data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } })
  }
  return Promise.reject(new Error(`unexpected GET ${url}`))
}

function renderPageAt(entry, ...planning) {
  planningQueue = planning.map((data) => (data instanceof Promise ? data : { data }))
  lastPlanning = planning.find((data) => !(data instanceof Promise)) ?? null
  const announcer = document.createElement('div')
  announcer.id = 'a11y-announcer'
  document.body.appendChild(announcer)
  return render(<MemoryRouter initialEntries={[entry]}><DashboardPage /></MemoryRouter>)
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
  localStorage.setItem('dumpit_help_seen', '1')
  mocks.get.mockReset().mockImplementation(handleGet)
  mocks.post.mockReset().mockResolvedValue({ data: {} })
  mocks.patch.mockReset()
  mocks.put.mockReset()
  mocks.delete.mockReset().mockResolvedValue({ data: {} })
  mocks.refreshCoins.mockReset()
  calendarEvents = []
  toasts = []
  window.addEventListener(TOAST_EVENT, collectToast)
  window.dispatchEvent(new Event('dumpit:catalog-updated'))
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  window.removeEventListener(TOAST_EVENT, collectToast)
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
  it('?tab=all로 열면 "전부" 탭이 눌려 있고, 파라미터가 없거나 모르는 값이면 "오늘" 탭이다', async () => {
    const tabsOf = () => screen.getByRole('group', { name: '할 일 날짜 필터' })
    const pressed = () => within(tabsOf()).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)

    const first = renderPageAt('/dashboard?tab=all', planningOf())
    await heroRegion()
    expect(pressed()).toEqual(['전부'])
    first.unmount()
    cleanup()

    renderPageAt('/dashboard?tab=bogus', planningOf())
    await heroRegion()
    expect(pressed()).toEqual(['오늘'])
  })

  it('§4.1 순서: 하루 제목 → 히어로 → 궤도선 → 해야 할 일 → 탭 → 목록 → 오늘 끝낸 일 → 달력', async () => {
    const { container } = renderPage(planningOf())
    const hero = await heroRegion()

    const h1 = screen.getByRole('heading', { level: 1, name: '대시보드' })
    expect(h1).toHaveClass('sr-only')
    const dayTitle = container.querySelector('.day-title')
    expect(dayTitle).toHaveTextContent('집안일이 있는 하루')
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
    expect(within(hero).getByText('오늘 할 일을 다 끝냈어요')).toBeInTheDocument()
    expect(within(hero).getByText('다음은 내일 09:00 치과 예약')).toBeInTheDocument()
    expect(within(hero).queryByRole('button')).not.toBeInTheDocument()
  })

  it('다음 할 일이 없으면 "남은 할 일이 없어요"', async () => {
    renderPage(planningOf({ today: [], tomorrow: [], recentDone: [], nowTask: null }))
    const hero = await heroRegion()
    expect(within(hero).getByText('지금 할 일이 없어요')).toBeInTheDocument()
    expect(within(hero).getByText('남은 할 일이 없어요')).toBeInTheDocument()
  })

  it('활동시간 밖(SLEEP)이나 추천이 없어도 오늘 남은 일이 있으면 히어로는 마감이 가장 이른 일이다', async () => {
    vi.setSystemTime(new Date(2026, 11, 9, 23, 10))
    const late = { ...GROCERY, taskId: 5, title: '설거지', deadline: at(0, 22) }
    const night = { ...GROCERY, taskId: 6, title: '일기 쓰기', deadline: at(0, 23, 50) }
    const night2 = { ...REPORT, taskId: 7, title: '내일 준비', deadline: at(0, 23, 40) }
    renderPage(planningOf({ overdue: [late], today: [night, night2], recentDone: [], suggestion: SLEEP }))
    const hero = await heroRegion()
    expect(within(hero).getByText('설거지')).toBeInTheDocument()
    expect(within(hero).getByText('22:00 마감 지남')).toHaveClass('text-danger')
    expect(within(hero).queryByText('지금 할 일이 없어요')).not.toBeInTheDocument()
    expect(heroCheck()).toBeEnabled()
    cleanup()
    document.getElementById('a11y-announcer')?.remove()

    renderPage(planningOf({ today: [night, night2], recentDone: [], nowTask: null }))
    const again = await heroRegion()
    expect(within(again).getByText('내일 준비')).toBeInTheDocument()
    expect(within(again).getByText('23:40 마감')).toHaveClass('text-warn')
  })

  it('마감 지난 일만 남아도 히어로는 그중 가장 이른 일이다', async () => {
    const older = { ...REPORT, taskId: 8, title: '서류 제출', deadline: at(-2, 9) }
    const newer = { ...GROCERY, taskId: 9, title: '택배 반품', deadline: at(-1, 18) }
    renderPage(planningOf({ overdue: [newer, older], today: [], recentDone: [], suggestion: SLEEP }))
    const hero = await heroRegion()
    expect(within(hero).getByText('서류 제출')).toBeInTheDocument()
    expect(within(hero).getByText('12/7(월) 09:00 마감 지남')).toHaveClass('text-danger')
  })

  it('오늘 일을 다 끝냈으면 마감 지난 일이 남아도 완주 상태이고, 다음 줄이 그 일을 알린다', async () => {
    const done = (task) => ({ ...task, status: 'DONE', completedAt: at(0, 9, 40) })
    const older = { ...REPORT, taskId: 8, title: '서류 제출', deadline: at(-1, 18) }
    renderPage(planningOf({ overdue: [older], today: [done(REPORT), done(GROCERY)], recentDone: [], suggestion: SLEEP }))
    const hero = await heroRegion()
    expect(within(hero).getByText('오늘 할 일을 다 끝냈어요')).toBeInTheDocument()
    expect(within(hero).getByText('다음은 12/8(화) 18:00 서류 제출')).toBeInTheDocument()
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

  it('창 focus가 오면 조용히 다시 받아 목록에 반영한다', async () => {
    renderPage(planningOf(), planningOf({ today: [REPORT, GROCERY, { ...DENTIST, taskId: 9, title: '새로 생긴 일', deadline: at(0, 21) }] }))
    await heroRegion()
    expect(screen.queryByRole('checkbox', { name: '새로 생긴 일 완료' })).not.toBeInTheDocument()
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(await screen.findByRole('checkbox', { name: '새로 생긴 일 완료' })).toBeInTheDocument()
  })

  it('자동 갱신이 실패해도 알림 없이 목록을 그대로 둔다', async () => {
    renderPage(planningOf())
    await heroRegion()
    planningQueue.push({ error: new Error('network') })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await waitFor(() => expect(mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning')).toHaveLength(2))
    await act(async () => {})
    expect(toasts).toEqual([])
    expect(screen.getByRole('checkbox', { name: '보고서 마감 완료' })).toBeInTheDocument()
  })

  it('체크 요청 뒤에 도착한 옛 자동 갱신 응답은 화면을 되돌리지 않는다', async () => {
    const afterDone = planningOf({
      today: [REPORT], recentDone: [LAUNDRY, { ...GROCERY, status: 'DONE', completedAt: at(0, 10), coinsGranted: 3 }], nowTask: REPORT,
    })
    const auto = deferred()
    renderPage(planningOf(), auto.promise, afterDone)
    mocks.patch.mockResolvedValueOnce({ data: { ...GROCERY, status: 'DONE', coinsGranted: 3 } })
    await heroRegion()

    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await waitFor(() => expect(mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning')).toHaveLength(2))
    fireEvent.click(screen.getByRole('checkbox', { name: '장보기 완료' }))
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: '장보기 완료' })).not.toBeInTheDocument())

    await act(async () => { auto.resolve({ data: planningOf() }) })
    expect(screen.queryByRole('checkbox', { name: '장보기 완료' })).not.toBeInTheDocument()
  })

  it('수정 모달이 열려 있는 동안 자동 갱신은 반영하지 않고, 닫으면 바로 따라잡는다', async () => {
    renderPage(planningOf(), planningOf({ today: [REPORT, GROCERY, { ...DENTIST, taskId: 9, title: '새로 생긴 일', deadline: at(0, 21) }] }))
    await heroRegion()
    const planningCalls = () => mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning').length
    const row = screen.getByRole('checkbox', { name: '보고서 마감 완료' }).closest('.task-row')
    fireEvent.click(within(row).getByRole('button', { name: '수정' }))
    const dialog = screen.getByRole('dialog', { name: '태스크 수정' })

    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(planningCalls()).toBe(1)
    expect(screen.queryByRole('checkbox', { name: '새로 생긴 일 완료' })).not.toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    expect(await screen.findByRole('checkbox', { name: '새로 생긴 일 완료' })).toBeInTheDocument()
    expect(planningCalls()).toBe(2)
  })

  it('자동 갱신 요청은 silent로 보낸다', async () => {
    renderPage(planningOf(), planningOf())
    await heroRegion()
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    const autoCall = mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning')[1]
    expect(autoCall[1]).toEqual({ silent: true })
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
    const dialog = screen.getByRole('dialog', { name: '태스크 수정' })

    // 모달이 열린 동안 목록이 새로 불러와져 제목이 바뀐다
    await act(async () => { window.dispatchEvent(new CustomEvent('dumpit:tasks-updated')) })
    await screen.findByRole('checkbox', { name: '보고서 최종 마감 완료' })

    fireEvent.click(within(dialog).getByRole('button', { name: '스티커 붙이기' }))
    fireEvent.click(await within(dialog).findByRole('button', { name: '스티커 별' }))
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

  it('히어로 마감: 오늘이 아니면 formatDueLabel, 지났으면 "마감 지남"', async () => {
    renderPage(planningOf({ today: [], recentDone: [], nowTask: DENTIST }))
    expect(within(await heroRegion()).getByText('내일 09:00 마감')).toBeInTheDocument()
    cleanup()

    const late = { ...REPORT, deadline: at(-1, 18) }
    renderPage(planningOf({ today: [], recentDone: [], nowTask: late }))
    const lateText = within(await heroRegion()).getByText('12/8(화) 18:00 마감 지남')
    expect(lateText).toHaveClass('text-danger')
    cleanup()

    const earlier = { ...REPORT, deadline: at(0, 8) }
    renderPage(planningOf({ today: [earlier], recentDone: [], nowTask: earlier }))
    expect(within(await heroRegion()).getByText('08:00 마감 지남')).toHaveClass('text-danger')
  })

  it('되돌리기 알림은 4초 뒤 사라지고 되돌리지 않는다', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0))
    renderPage(planningOf(), planningOf({ today: [GROCERY], nowTask: GROCERY }))
    mocks.patch.mockResolvedValueOnce({ data: { ...REPORT, status: 'DONE', coinsGranted: 3 } })
    await heroRegion()
    fireEvent.click(heroCheck())
    await screen.findByRole('button', { name: '되돌리기' })
    // 알림의 닫힘 타이머는 effect에서 시작한다 — 시간을 돌리기 전에 effect를 비운다
    await act(async () => {})

    act(() => { vi.advanceTimersByTime(3900) })
    expect(screen.getByRole('button', { name: '되돌리기' })).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(200) })
    expect(screen.queryByRole('button', { name: '되돌리기' })).not.toBeInTheDocument()
    expect(document.querySelector('.undo-toast')).not.toBeInTheDocument()
    expect(mocks.patch).toHaveBeenCalledTimes(1)
  })

  it('자정을 넘기면 목록을 한 번 다시 불러오고, 목록의 "오늘"·"오늘 끝낸 일"도 같은 시계를 따른다', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 9, 23, 59, 30))
    const refetch = deferred()
    renderPage(planningOf({ recentDone: [{ ...LAUNDRY, completedAt: at(0, 23, 30) }] }), refetch.promise)
    await heroRegion()
    const planningCalls = () => mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning').length
    const groceryDue = () => screen.getByRole('checkbox', { name: '장보기 완료' }).closest('.task-row').querySelector('.task-row-due')
    expect(planningCalls()).toBe(1)
    expect(groceryDue()).toHaveTextContent('오늘 20:00')
    expect(screen.getByRole('button', { name: '오늘 끝낸 일 1개 보기' })).toBeInTheDocument()

    act(() => { vi.advanceTimersByTime(30_000) })
    await waitFor(() => expect(planningCalls()).toBe(2))
    // 다시 불러오기가 오기 전에도 목록은 새 날짜 기준이다 — 어제 끝낸 일은 "오늘 끝낸 일"이 아니다
    expect(groceryDue()).toHaveTextContent('12/9(수) 20:00')
    expect(screen.queryByRole('button', { name: /^오늘 끝낸 일/ })).not.toBeInTheDocument()

    act(() => { vi.advanceTimersByTime(120_000) })
    await act(async () => {})
    expect(planningCalls()).toBe(2)
  })

  it('목록에서 이미 체크를 푼 뒤 되돌리기는 PATCH·음수 코인 없이 알림만 닫는다', async () => {
    const doneReport = { ...REPORT, status: 'DONE', completedAt: at(0, 10), coinsGranted: 3 }
    renderPage(
      planningOf(),
      planningOf({ today: [GROCERY], recentDone: [LAUNDRY, doneReport], nowTask: GROCERY }),
      planningOf(),
    )
    mocks.patch
      .mockResolvedValueOnce({ data: { ...REPORT, status: 'DONE', coinsGranted: 3 } })
      .mockResolvedValueOnce({ data: { ...REPORT, status: 'TODO', coinsGranted: 0 } })
    await heroRegion()
    fireEvent.click(heroCheck())
    const undo = await screen.findByRole('button', { name: '되돌리기' })

    fireEvent.click(screen.getByRole('button', { name: '오늘 끝낸 일 2개 보기' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '보고서 마감 완료', checked: true }))
    await waitFor(() => expect(mocks.patch).toHaveBeenLastCalledWith('/tasks/1', { status: 'TODO' }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: '보고서 마감 완료', checked: false })).toBeInTheDocument())
    const negativePops = () => [...document.querySelectorAll('.coin-pop')].filter((el) => el.textContent === '-3').length
    expect(negativePops()).toBe(1)

    fireEvent.click(undo)
    expect(screen.queryByRole('button', { name: '되돌리기' })).not.toBeInTheDocument()
    await act(async () => {})
    expect(mocks.patch).toHaveBeenCalledTimes(2)
    expect(negativePops()).toBe(1)
  })

  it('상태 PATCH 실패: 403·5xx는 인터셉터가 알리므로 페이지는 알리지 않고, 응답이 없으면 한 번 알린다', async () => {
    renderPage(planningOf())
    await heroRegion()
    mocks.patch
      .mockRejectedValueOnce({ response: { status: 503, data: {} } })
      .mockRejectedValueOnce({ response: { status: 403, data: {} } })
      .mockRejectedValueOnce(new Error('Network Error'))

    fireEvent.click(screen.getByRole('checkbox', { name: '장보기 완료' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('checkbox', { name: '장보기 완료' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(toasts).toEqual([])

    fireEvent.click(screen.getByRole('checkbox', { name: '장보기 완료' }))
    await waitFor(() => expect(toasts).toEqual(['할 일 상태를 바꾸지 못했어요.']))
  })

  it('다시 불러오기가 응답 없이 실패하면 "목록을 새로 불러오지 못했어요"를 한 번 알린다(5xx는 인터셉터 몫)', async () => {
    renderPage(planningOf())
    await heroRegion()
    planningQueue.push({ error: new Error('Network Error') })
    await act(async () => { window.dispatchEvent(new CustomEvent('dumpit:tasks-updated')) })
    await waitFor(() => expect(toasts).toEqual(['목록을 새로 불러오지 못했어요']))

    planningQueue.push({ error: { response: { status: 502, data: {} } } })
    await act(async () => { window.dispatchEvent(new CustomEvent('dumpit:tasks-updated')) })
    await waitFor(() => expect(mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning')).toHaveLength(3))
    await act(async () => {})
    expect(toasts).toEqual(['목록을 새로 불러오지 못했어요'])
  })

  it('처음 불러오기 실패는 본문 문구만 보이고 알림은 띄우지 않는다', async () => {
    mocks.get.mockImplementation((url) => (url === '/dashboard/planning' ? Promise.reject(new Error('down')) : handleGet(url)))
    render(<MemoryRouter><DashboardPage /></MemoryRouter>)
    await screen.findByText('할 일을 불러오지 못했어요')
    expect(toasts).toEqual([])
  })

  it('달력 가져오기가 애매하게 실패하고 다시 불러오기도 실패하면 잠긴 채로 두고, 나중에 다시 불러오기가 성공하면 그때 판정한다', async () => {
    calendarEvents = [{ id: 'g-1', summary: '팀 회의', start: at(0, 15), end: at(0, 16) }]
    const imported = { taskId: 9, title: '팀 회의', status: 'TODO', category: 'APPOINTMENT', deadline: at(0, 16), startTime: at(0, 15), endTime: at(0, 16) }
    renderPage(planningOf())
    await heroRegion()
    mocks.post.mockRejectedValueOnce({ response: { status: 504, data: {} } })
    planningQueue.push({ error: new Error('Network Error') })

    fireEvent.click(await screen.findByRole('button', { name: /^12월 9일/ }))
    const pinned = screen.getByRole('group', { name: '12월 9일 일정' })
    fireEvent.click(within(pinned).getByRole('button', { name: /태스크로 가져오기/ }))
    await waitFor(() => expect(toasts).toContain('목록을 새로 불러오지 못했어요'))
    await act(async () => {})
    const button = () => within(screen.getByRole('group', { name: '12월 9일 일정' })).getByRole('button', { name: /태스크로|가져오는/ })
    expect(button()).toHaveTextContent('가져오는 중…')
    expect(button()).toBeDisabled()

    // 나중에 다른 이유로 다시 불러오기가 성공 — 서버가 저장해 두었으면 "가져왔어요"
    planningQueue.push({ data: { ...planningOf(), tasks: [...planningOf().tasks, imported] } })
    await act(async () => { window.dispatchEvent(new CustomEvent('dumpit:tasks-updated')) })
    await waitFor(() => expect(button()).toHaveTextContent(/^태스크로 가져왔어요$/))
    expect(mocks.post).toHaveBeenCalledTimes(1)
  })

  it('첫 방문 빈 대시보드에서는 둘러보기가 자동 실행되고 예시 할 일 3개를 메모리에만 표시했다가 종료 시 즉시 지운다', async () => {
    localStorage.removeItem('dumpit_help_seen')
    renderPage(planningOf({ today: [], tomorrow: [], recentDone: [], nowTask: null }))

    const tourDialog = await screen.findByRole('dialog', { name: '화면 둘러보기 1 / 4' })
    expect(tourDialog).toBeInTheDocument()
    // 예시 할 일 3개가 화면에만 표시되며 서버 쓰기 요청 없음
    expect(within(screen.getByTestId('dashboard-hero')).getByText('발표 자료 만들기')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '헬스장 가기 완료' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '도서관 책 반납 완료' })).toBeInTheDocument()
    expect(mocks.post).not.toHaveBeenCalled()

    // 건너뛰기 후 즉시 예시 할 일 제거 + localStorage 기록
    fireEvent.click(within(tourDialog).getByRole('button', { name: '건너뛰기' }))
    expect(screen.queryByRole('dialog', { name: /화면 둘러보기/ })).not.toBeInTheDocument()
    expect(localStorage.getItem('dumpit_help_seen')).toBe('1')
    expect(within(screen.getByTestId('dashboard-hero')).getByText('지금 할 일이 없어요')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: '헬스장 가기 완료' })).not.toBeInTheDocument()
  })

  it('/dashboard?tour=1로 진입하면 이미 본 사용자도 둘러보기를 다시 시작한다', async () => {
    renderPageAt('/dashboard?tour=1', planningOf())
    expect(await screen.findByRole('dialog', { name: '화면 둘러보기 1 / 4' })).toBeInTheDocument()
  })

  it('대시보드 불러오기에 실패하면 첫 방문이라도 둘러보기를 열지 않는다', async () => {
    localStorage.removeItem('dumpit_help_seen')
    mocks.get.mockImplementation((url) => (url === '/dashboard/planning' ? Promise.reject(new Error('down')) : handleGet(url)))
    render(<MemoryRouter><DashboardPage /></MemoryRouter>)

    await screen.findByText('할 일을 불러오지 못했어요')
    expect(screen.queryByRole('dialog', { name: /화면 둘러보기/ })).not.toBeInTheDocument()
  })
})
