/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StatsPage from './StatsPage'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    default: { get: mocks.get },
  }
})

const stats = {
  totalDone: 142,
  pomodoroTotalSessions: 7,
  pomodoroTotalMinutes: 185,
  streak: 12,
  coinBalance: 420,
  brainDumpCount: 34,
  ideaCount: 27,
  categoryBreakdown: { WORK: 80, STUDY: 42, HEALTH: 20, ROUTINE: 99 },
  heatmap: {
    '2026-12-01': 1,
    '2026-12-02': 3,
    '2026-12-03': 2,
    '2026-12-04': 0,
  },
}

const routineStats30d = {
  totalCompleted: 307,
  periodSuccessRate: 0.75,
  routines: [
    { routineId: 3, name: '기타 연습', category: 'HOBBY', enabled: false, succeeded: 0, counted: 0, successRate: null },
    { routineId: 1, name: '영단어 30개', category: 'STUDY', enabled: true, succeeded: 22, counted: 29, successRate: 22 / 29 },
    { routineId: 2, name: '아침 스트레칭', category: 'HEALTH', enabled: true, succeeded: 12, counted: 13, successRate: 12 / 13 },
  ],
}

const routineStatsAll = {
  totalCompleted: 307,
  periodSuccessRate: 0.82,
  routines: [
    { routineId: 2, name: '아침 스트레칭', category: 'HEALTH', enabled: true, succeeded: 96, counted: 118, successRate: 96 / 118 },
  ],
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/mypage/stats']}>
      <StatsPage />
    </MemoryRouter>,
  )
}

describe('StatsPage (mypage_v2 C1·C2)', () => {
  beforeEach(() => {
    mocks.get.mockReset().mockImplementation((url, config) => {
      if (url === '/me/stats') return Promise.resolve({ data: stats })
      if (url === '/me/routine-stats') {
        return Promise.resolve({
          data: config?.params?.period === 'all' ? routineStatsAll : routineStats30d,
        })
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('브레드크럼과 형광펜 6개 숫자 줄을 그리고 테마 부제·별빛 로그·네온 글로우를 제거한다', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { level: 1, name: '통계' })).toHaveClass('sr-only')
    const crumb = screen.getByRole('navigation', { name: '위치' })
    expect(within(crumb).getByRole('link', { name: '마이페이지' })).toHaveAttribute('href', '/mypage')
    expect(within(crumb).getByText('통계')).toHaveAttribute('aria-current', 'page')

    const band = screen.getByRole('region', { name: '숫자로 본 기록' })
    expect(within(band).getByText('완료한 할 일')).toBeInTheDocument()
    expect(within(band).getByText('142')).toHaveClass('px-highlight')
    expect(within(band).getByText('브레인덤프')).toBeInTheDocument()
    expect(within(band).getByText('34')).toHaveClass('px-highlight')
    expect(within(band).getByText('아이디어')).toBeInTheDocument()
    expect(within(band).getByText('27')).toHaveClass('px-highlight')
    expect(within(band).getByText('뽀모도로 집중')).toBeInTheDocument()
    expect(within(band).getByText('7회')).toHaveClass('px-highlight')
    expect(within(band).getByText('누적 3시간 5분')).toBeInTheDocument()
    expect(within(band).getByText('연속 달성')).toBeInTheDocument()
    expect(within(band).getByText('12일')).toHaveClass('px-highlight')
    expect(within(band).getByText('오늘 기준')).toBeInTheDocument()
    expect(within(band).getByText('보유 코인')).toBeInTheDocument()
    expect(within(band).getByText('420')).toHaveClass('px-highlight')

    for (const forbidden of ['수거한 생각', '집중 관제', '궤도 유지', '자원', '별빛 로그']) {
      expect(document.body.textContent).not.toContain(forbidden)
    }
    expect(document.querySelector('.star-log-3')).toBeNull()
  })

  it('루틴 기록을 회차 유무→성공률순으로 정렬하고 30일/전체 TabStrip 전환을 지원한다', async () => {
    renderPage()

    const routineSec = await screen.findByRole('region', { name: '루틴 기록' })
    expect(mocks.get).toHaveBeenCalledWith('/me/routine-stats', { params: { period: '30d' } })
    expect(within(routineSec).getByText('307회')).toHaveClass('px-highlight')
    expect(within(routineSec).getByText('75%')).toHaveClass('px-highlight')
    expect(within(routineSec).getByText('평균 성공률 · 최근 30일')).toBeInTheDocument()

    const rows = within(routineSec).getAllByRole('listitem')
    expect(rows.map((li) => li.textContent)).toEqual([
      expect.stringContaining('아침 스트레칭'),
      expect.stringContaining('영단어 30개'),
      expect.stringContaining('기타 연습'),
    ])
    expect(rows[0]).toHaveTextContent('건강')
    expect(rows[0]).toHaveTextContent('92%')
    expect(rows[0]).toHaveTextContent('13번 중 12번')
    expect(within(rows[0]).getByText('92%')).not.toHaveClass('px-highlight')

    expect(rows[2]).toHaveTextContent('꺼짐')
    expect(rows[2]).toHaveTextContent('–')
    expect(rows[2]).toHaveTextContent('회차 없음')

    const allTab = within(routineSec).getByRole('button', { name: '전체' })
    expect(within(routineSec).getByRole('button', { name: '30일' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(allTab)

    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/me/routine-stats', { params: { period: 'all' } }))
    expect(await within(routineSec).findByText('평균 성공률 · 전체 기간')).toBeInTheDocument()
    expect(within(routineSec).getByText('82%')).toHaveClass('px-highlight')
  })

  it('완료 기록 히트맵과 카테고리별 완료(학습→학업, 루틴 제외 + 안내)를 표시한다', async () => {
    renderPage()

    const heatSec = await screen.findByRole('region', { name: '완료 기록' })
    expect(within(heatSec).getByRole('img', { name: '최근 28주 완료 기록, 총 6개 완료' })).toBeInTheDocument()
    expect(within(heatSec).getByText('6')).toHaveClass('px-highlight')

    const catSec = screen.getByRole('region', { name: '카테고리별 완료' })
    // ROUTINE(99)은 제외되므로 80 + 42 + 20 = 142
    expect(within(catSec).getByText('142')).toHaveClass('px-highlight')
    expect(within(catSec).getByText('업무')).toBeInTheDocument()
    expect(within(catSec).getByText('학업')).toBeInTheDocument()
    expect(within(catSec).getByText('건강')).toBeInTheDocument()
    expect(within(catSec).queryByText('학습')).not.toBeInTheDocument()
    expect(within(catSec).getByText('루틴으로 끝낸 일은 그 루틴의 카테고리로 들어가요.')).toBeInTheDocument()
  })

  it('루틴 기록만 실패해도 기본 통계를 유지하고 루틴 기록만 다시 시도한다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, config) => (
      url === '/me/routine-stats' ? Promise.reject(new Error('boom')) : base(url, config)
    ))

    renderPage()
    expect(await screen.findByText('완료한 할 일')).toBeInTheDocument()
    expect(await screen.findByText('루틴 기록을 불러오지 못했어요.')).toBeInTheDocument()

    mocks.get.mockImplementation(base)
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByText('아침 스트레칭')).toBeInTheDocument()
  })

  it('신규 사용자 빈 상태를 차분하게 보여준다', async () => {
    mocks.get.mockImplementation((url) => {
      if (url === '/me/stats') {
        return Promise.resolve({
          data: {
            totalDone: 0,
            pomodoroTotalSessions: 0,
            pomodoroTotalMinutes: 0,
            streak: 0,
            coinBalance: 0,
            brainDumpCount: 0,
            ideaCount: 0,
            categoryBreakdown: {},
            heatmap: {},
          },
        })
      }
      if (url === '/me/routine-stats') {
        return Promise.resolve({ data: { totalCompleted: 0, periodSuccessRate: null, routines: [] } })
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })

    renderPage()
    expect(await screen.findByText('아직 루틴 기록이 없어요.')).toBeInTheDocument()
    expect(screen.getByText('할 일을 끝내면 여기에 카테고리별로 모여요.')).toBeInTheDocument()
  })

  it('통계 전체 조회가 실패하면 오류 화면과 다시 시도를 표시한다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, config) => (
      url === '/me/stats' ? Promise.reject(new Error('network')) : base(url, config)
    ))

    renderPage()
    expect(await screen.findByText('통계를 불러오지 못했어요.')).toBeInTheDocument()

    mocks.get.mockImplementation(base)
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByText('완료한 할 일')).toBeInTheDocument()
  })

  it('창 focus 자동 갱신은 silent로 /me/stats와 /me/routine-stats를 요청한다', async () => {
    renderPage()
    await screen.findByText('아침 스트레칭')
    mocks.get.mockClear()

    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2))
    const calls = mocks.get.mock.calls
    expect(calls.map(([url]) => url).sort()).toEqual(['/me/routine-stats', '/me/stats'])
    expect(calls.every(([, config]) => config?.silent === true)).toBe(true)
  })
})
