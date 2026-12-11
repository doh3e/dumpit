/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import MyPage from './MyPage'
import { readPendingDump, textHash, writePendingDump } from '../services/brainDumpPending'
import { readResultDraft, writeResultDraft } from '../services/brainDumpResultDraft'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  clearDraft: vi.fn(),
  refreshCoins: vi.fn(),
  reducedMotion: false,
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    default: { get: mocks.get, patch: mocks.patch, delete: mocks.delete },
  }
})

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    refreshCoins: mocks.refreshCoins,
    user: { email: 'tester@example.com', equipments: { STATION: 'station.dog' } },
  }),
}))

vi.mock('../services/brainDumpDraft', () => ({
  clearDraft: (...args) => mocks.clearDraft(...args),
}))

vi.mock('../hooks/useReducedMotion', () => ({
  default: () => mocks.reducedMotion,
}))

const profile = {
  nickname: '우주정리인',
  email: 'tester@example.com',
  picture: null,
  bio: '천천히 정리하고 있어요.',
}

const stats = {
  totalDone: 12,
  pomodoroTotalSessions: 7,
  pomodoroTotalMinutes: 185,
  streak: 4,
  coinBalance: 230,
  brainDumpCount: 9,
  ideaCount: 5,
  categoryBreakdown: { WORK: 8, STUDY: 4 },
  heatmap: { '2026-09-11': 2, '2026-09-12': 1 },
}

const routineStats = {
  totalCompleted: 128,
  periodSuccessRate: 0.74,
  routines: [
    { routineId: 1, name: '아침 스트레칭', category: 'HEALTH', enabled: true, succeeded: 23, counted: 28, successRate: 0.82 },
    { routineId: 2, name: '새 루틴', category: null, enabled: false, succeeded: 0, counted: 0, successRate: null },
  ],
}

function renderPage() {
  return render(
    <MemoryRouter>
      <MyPage />
    </MemoryRouter>,
  )
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

describe('MyPage', () => {
  beforeEach(() => {
    mocks.reducedMotion = false
    mocks.get.mockReset().mockImplementation((url) => {
      if (url === '/me/profile') return Promise.resolve({ data: profile })
      if (url === '/me/stats') return Promise.resolve({ data: stats })
      if (url === '/tasks/overdue') return Promise.resolve({ data: [] })
      if (url === '/me/settings') return Promise.resolve({ data: { aiMemory: '운동은 오전에 계획해줘.' } })
      if (url === '/me/routine-stats') return Promise.resolve({ data: routineStats })
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    mocks.patch.mockReset().mockImplementation((url, body) => {
      if (url === '/me/profile') return Promise.resolve({ data: { ...profile, bio: body.bio } })
      if (url === '/me/settings') return Promise.resolve({ data: { aiMemory: body.aiMemory } })
      return Promise.resolve({ data: {} })
    })
    mocks.delete.mockReset().mockResolvedValue({ data: {} })
    mocks.clearDraft.mockReset()
    mocks.refreshCoins.mockReset()
    vi.spyOn(window, 'alert').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('보이는 제목과 refined 프로필 편집을 제공하며 취소·저장·초점을 보존한다', async () => {
    renderPage()

    const heading = await screen.findByRole('heading', { level: 1, name: '마이페이지' })
    expect(heading).toHaveClass('page-refined-heading')
    expect(heading.parentElement).not.toHaveClass('px-4', 'py-8')
    const profileCard = screen.getByText('우주정리인').closest('.surface-refined')
    const edit = within(profileCard).getByRole('button', { name: '수정' })
    expect(edit).toHaveClass('btn-refined')
    fireEvent.click(edit)

    const input = screen.getByRole('textbox', { name: '자기소개를 입력하세요' })
    expect(input).toHaveClass('input-refined')
    expect(input).toHaveAttribute('maxlength', '500')
    expect(input).toHaveFocus()
    fireEvent.change(input, { target: { value: '취소할 소개' } })
    fireEvent.click(within(profileCard).getByRole('button', { name: '취소' }))
    expect(screen.getByText(profile.bio)).toBeInTheDocument()

    fireEvent.click(within(profileCard).getByRole('button', { name: '수정' }))
    fireEvent.change(screen.getByRole('textbox', { name: '자기소개를 입력하세요' }), { target: { value: '새 자기소개' } })
    fireEvent.click(within(profileCard).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/me/profile', { bio: '새 자기소개' }))
    expect(await screen.findByText('새 자기소개')).toBeInTheDocument()
  })

  it('AI 메모리 500자·초점·취소를 유지하고 저장 실패 뒤 재시도한다', async () => {
    mocks.patch
      .mockRejectedValueOnce({ response: { data: { message: '저장할 수 없어요.' } } })
      .mockResolvedValueOnce({ data: { aiMemory: '오후에는 짧은 일을 추천해줘.' } })
    renderPage()
    await screen.findByRole('heading', { name: '마이페이지' })

    const memoryCard = screen.getByText(/AI 메모리/).closest('.surface-refined')
    fireEvent.click(within(memoryCard).getByRole('button', { name: '수정' }))
    const memoryInput = screen.getByRole('textbox', { name: 'AI 메모리' })
    expect(memoryInput).toHaveClass('input-refined')
    expect(memoryInput).toHaveAttribute('maxlength', '500')
    expect(memoryInput).toHaveFocus()
    fireEvent.change(memoryInput, { target: { value: '취소할 메모리' } })
    fireEvent.click(within(memoryCard).getByRole('button', { name: '취소' }))
    expect(screen.getByText('운동은 오전에 계획해줘.')).toBeInTheDocument()

    fireEvent.click(within(memoryCard).getByRole('button', { name: '수정' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'AI 메모리' }), { target: { value: ' 오후에는 짧은 일을 추천해줘. ' } })
    fireEvent.click(within(memoryCard).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith('저장할 수 없어요.'))
    expect(screen.getByRole('textbox', { name: 'AI 메모리' })).toHaveValue(' 오후에는 짧은 일을 추천해줘. ')

    fireEvent.click(within(memoryCard).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenLastCalledWith('/me/settings', { aiMemory: '오후에는 짧은 일을 추천해줘.' }))
    expect(await screen.findByText('오후에는 짧은 일을 추천해줘.')).toBeInTheDocument()
  })

  it('통계 group의 화살표와 포인터 드래그를 유지하고 reduced motion에서는 smooth를 끈다', async () => {
    mocks.reducedMotion = true
    renderPage()
    const slider = await screen.findByRole('group', { name: '통계 카드, 좌우 화살표로 이동' })
    const scrollBy = vi.fn()
    slider.scrollBy = scrollBy
    slider.setPointerCapture = vi.fn()
    slider.scrollLeft = 20

    expect(slider).toHaveAttribute('tabindex', '0')
    expect(slider).toHaveStyle({ scrollBehavior: 'auto' })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(scrollBy).toHaveBeenNthCalledWith(1, { left: 140, behavior: 'auto' })
    expect(scrollBy).toHaveBeenNthCalledWith(2, { left: -140, behavior: 'auto' })

    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1 })
    fireEvent.pointerMove(slider, { clientX: 130, pointerId: 1 })
    expect(slider.scrollLeft).toBe(-10)
  })

  it('장착 기록에 정거장이 남아 있어도 정거장 문구 없이 통계 제목을 보여준다', async () => {
    renderPage()
    expect(await screen.findByText('통계')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('정거장')
  })

  it('회원 탈퇴 확인을 refined Dialog와 파괴적 버튼으로 표시한다', async () => {
    renderPage()
    await screen.findByRole('heading', { name: '마이페이지' })
    const withdraw = screen.getByRole('button', { name: '회원 탈퇴' })
    expect(withdraw).toHaveClass('btn-refined', 'btn-refined-danger')
    fireEvent.click(withdraw)

    const dialog = screen.getByRole('dialog', { name: '회원 탈퇴' })
    expect(dialog.firstElementChild).toHaveClass('surface-refined', 'p-5')
    expect(within(dialog).getByRole('heading', { level: 2, name: '회원 탈퇴' })).toHaveClass('font-galmuri')
    expect(within(dialog).getByRole('button', { name: '취소' })).toHaveClass('btn-refined')
    expect(within(dialog).getByRole('button', { name: '탈퇴' })).toHaveClass('btn-refined', 'btn-refined-danger')
  })

  it('탈퇴 성공 뒤 그 계정의 결과 초안 v2와 보내는 중 표식을 지우고 다른 계정 것은 둔다', async () => {
    localStorage.clear()
    const draft = { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 }
    writeResultDraft('tester@example.com', draft)
    writeResultDraft('other@example.com', draft)
    writePendingDump('tester@example.com', { requestId: 'r1', textHash: textHash('글') })
    writePendingDump('other@example.com', { requestId: 'r2', textHash: textHash('글') })
    renderPage()
    await screen.findByRole('heading', { name: '마이페이지' })
    fireEvent.click(screen.getByRole('button', { name: '회원 탈퇴' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: '회원 탈퇴' })).getByRole('button', { name: '탈퇴' }))

    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/me/account'))
    await waitFor(() => expect(readResultDraft('tester@example.com')).toBeNull())
    expect(readPendingDump('tester@example.com')).toBeNull()
    expect(readResultDraft('other@example.com')).toMatchObject({ dumpId: 'd1' })
    expect(readPendingDump('other@example.com')).toMatchObject({ requestId: 'r2' })
    expect(mocks.clearDraft).toHaveBeenCalledWith('tester@example.com')
    expect(window.alert).not.toHaveBeenCalled()
  })

  it('탈퇴 성공 뒤 해당 계정 초안을 지우고 삭제 실패도 탈퇴 실패로 바꾸지 않는다', async () => {
    mocks.clearDraft.mockImplementationOnce(() => { throw new Error('민감한 삭제 오류') })
    writePendingDump('tester@example.com', { requestId: 'r1', textHash: textHash('글') })
    renderPage()
    await screen.findByRole('heading', { name: '마이페이지' })
    fireEvent.click(screen.getByRole('button', { name: '회원 탈퇴' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: '회원 탈퇴' })).getByRole('button', { name: '탈퇴' }))

    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/me/account'))
    expect(mocks.clearDraft).toHaveBeenCalledWith('tester@example.com')
    expect(readPendingDump('tester@example.com')).toBeNull()
    expect(window.alert).toHaveBeenCalledWith('탈퇴했지만 이 기기의 원문 초안을 지우지 못했어요.')
    expect(window.alert.mock.calls.flat().join(' ')).not.toContain('민감한 삭제 오류')
  })

  it('루틴 기록을 30일 기준으로 보여주고 회차 없는 행은 –, 꺼진 루틴은 흐리게 표시한다', async () => {
    renderPage()
    expect(await screen.findByText('루틴 기록')).toBeInTheDocument()
    expect(mocks.get).toHaveBeenCalledWith('/me/routine-stats', { params: { period: '30d' } })
    expect(await screen.findByText('총 완수 128회 · 평균 성공률 74%')).toBeInTheDocument()
    const row = screen.getByText('아침 스트레칭').closest('li')
    expect(row).toHaveTextContent('건강')
    expect(row).toHaveTextContent('82%')
    expect(row).toHaveTextContent('23/28')
    expect(within(row).getByRole('img', { name: '아침 스트레칭 성공률 82%' })).toBeInTheDocument()
    expect(row).not.toHaveClass('opacity-60')
    const off = screen.getByText('새 루틴').closest('li')
    expect(off).toHaveTextContent('루틴')
    expect(off).toHaveTextContent('–')
    expect(off).toHaveClass('opacity-60')
  })

  it('전체 토글로 기간을 바꿔 다시 요청한다', async () => {
    renderPage()
    const all = await screen.findByRole('button', { name: '전체' })
    expect(screen.getByRole('button', { name: '30일' })).toHaveAttribute('aria-pressed', 'true')
    expect(all).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(all)
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/me/routine-stats', { params: { period: 'all' } }))
    expect(screen.getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '30일' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('루틴이 없으면 빈 상태 문구를 보여준다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url) => (url === '/me/routine-stats'
      ? Promise.resolve({ data: { totalCompleted: 0, periodSuccessRate: null, routines: [] } })
      : base(url)))
    renderPage()
    expect(await screen.findByText('아직 루틴 기록이 없어요.')).toBeInTheDocument()
  })

  it('루틴 통계 요청이 실패해도 프로필과 기존 통계는 표시한다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url) => (url === '/me/routine-stats'
      ? Promise.reject(new Error('boom'))
      : base(url)))
    renderPage()
    expect(await screen.findByText('우주정리인')).toBeInTheDocument()
    expect(await screen.findByText('루틴 기록을 불러오지 못했어요.')).toBeInTheDocument()
    expect(screen.queryByText('아직 루틴 기록이 없어요.')).not.toBeInTheDocument()
  })

  it('루틴 통계 실패 뒤 다시 시도하면 불러온다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url) => (url === '/me/routine-stats'
      ? Promise.reject(new Error('boom'))
      : base(url)))
    renderPage()
    const retry = await screen.findByRole('button', { name: '다시 시도' })
    expect(retry).toHaveClass('btn-refined-text')

    mocks.get.mockImplementation(base)
    fireEvent.click(retry)
    await waitFor(() => expect(screen.queryByText('루틴 기록을 불러오지 못했어요.')).not.toBeInTheDocument())
  })

  it('창 focus가 오면 통계·기한 초과·루틴 기록을 다시 받되 프로필 편집 입력은 건드리지 않는다', async () => {
    renderPage()
    const profileCard = (await screen.findByText('우주정리인')).closest('.surface-refined')
    fireEvent.click(within(profileCard).getByRole('button', { name: '수정' }))
    const bio = screen.getByRole('textbox', { name: '자기소개를 입력하세요' })
    fireEvent.change(bio, { target: { value: '쓰는 중' } })
    const base = mocks.get.getMockImplementation()
    const overdueTask = { taskId: 5, title: '밀린 일', deadline: '2026-12-01T10:00:00' }
    mocks.get.mockImplementation((url, ...rest) => (url === '/tasks/overdue' ? Promise.resolve({ data: [overdueTask] }) : base(url, ...rest)))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(await screen.findByText('밀린 일')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '자기소개를 입력하세요' })).toHaveValue('쓰는 중')
  })

  it('기한 초과 완료 요청 뒤에 도착한 옛 자동 갱신 응답은 완료한 일을 되살리지 않는다', async () => {
    const overdueTask = { taskId: 5, title: '밀린 일', deadline: '2026-12-01T10:00:00' }
    const base = mocks.get.getMockImplementation()
    let overdueList = [overdueTask]
    mocks.get.mockImplementation((url, ...rest) => (url === '/tasks/overdue' ? Promise.resolve({ data: overdueList }) : base(url, ...rest)))
    renderPage()
    await screen.findByText('밀린 일')
    let resolveAuto
    mocks.get.mockImplementation((url, ...rest) => {
      if (url === '/tasks/overdue') return new Promise((resolve) => { resolveAuto = resolve })
      return base(url, ...rest)
    })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    mocks.get.mockImplementation((url, ...rest) => (url === '/tasks/overdue' ? Promise.resolve({ data: [] }) : base(url, ...rest)))

    fireEvent.click(screen.getByRole('button', { name: '완료' }))
    await waitFor(() => expect(screen.queryByText('밀린 일')).not.toBeInTheDocument())

    await act(async () => { resolveAuto({ data: overdueList }) })
    expect(screen.queryByText('밀린 일')).not.toBeInTheDocument()
  })

  it('완료 PATCH가 끝난 뒤 후속 통계 조회를 기다리는 사이에 도착한 옛 자동 갱신도 버린다', async () => {
    const overdueTask = { taskId: 5, title: '밀린 일', deadline: '2026-12-01T10:00:00' }
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, ...rest) => (url === '/tasks/overdue' ? Promise.resolve({ data: [overdueTask] }) : base(url, ...rest)))
    renderPage()
    await screen.findByText('밀린 일')
    let resolveAuto
    let resolveStats
    let statsCalls = 0
    mocks.get.mockImplementation((url, ...rest) => {
      if (url === '/tasks/overdue') return new Promise((resolve) => { resolveAuto = resolve })
      if (url === '/me/stats') {
        statsCalls += 1
        if (statsCalls === 2) return new Promise((resolve) => { resolveStats = resolve })
      }
      return base(url, ...rest)
    })
    let resolvePatch
    mocks.patch.mockImplementationOnce(() => new Promise((resolve) => { resolvePatch = resolve }))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    fireEvent.click(screen.getByRole('button', { name: '완료' }))
    await act(async () => { resolvePatch({ data: {} }) })
    await waitFor(() => expect(resolveStats).toBeTypeOf('function'))

    await act(async () => { resolveAuto({ data: [overdueTask] }) })
    expect(screen.queryByText('밀린 일')).not.toBeInTheDocument()
    await act(async () => { resolveStats({ data: stats }) })
  })

  it('자동 갱신 요청은 silent로 보낸다', async () => {
    renderPage()
    await screen.findByText('루틴 기록')
    mocks.get.mockClear()
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    const calls = mocks.get.mock.calls
    expect(calls.map(([url]) => url).sort()).toEqual(['/me/routine-stats', '/me/stats', '/tasks/overdue'])
    expect(calls.every(([, config]) => config?.silent === true)).toBe(true)
  })
})
