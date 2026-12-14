// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Layout from './Layout'
import { setTourState } from '../tour/tourState'

vi.mock('./Header', () => ({ default: () => null }))
vi.mock('./Sidebar', () => ({ default: ({ tasks }) => { mocks.sidebarTasks = tasks; return null } }))
vi.mock('./Footer', () => ({ default: () => null }))
const mocks = vi.hoisted(() => ({ user: null, get: vi.fn(), sidebarTasks: null }))
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('../../services/api', () => ({ default: { get: mocks.get, post: vi.fn() } }))

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="*" element={<p>본문</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

beforeEach(() => {
  mocks.user = null
  mocks.get.mockReset()
  setTourState(false, false)
  localStorage.setItem('dumpit_help_seen', '1')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

afterEach(() => {
  cleanup()
  setTourState(false, false)
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('Layout 별 배경', () => {
  it.each([
    '/dashboard',
    '/dashboard/',
    '/brain-dump',
    '/routines',
    '/ideas',
    '/shop',
    '/mypage',
    '/mypage/stats',
    '/notices',
    '/help',
    '/settings',
    '/admin',
  ])('로그인 후 도트 화면(%s)에는 별 배경을 그리지 않는다', (path) => {
    const { container } = renderAt(path)
    expect(screen.getByText('본문')).toBeInTheDocument()
    expect(container.querySelector('.starfield')).toBeNull()
  })

  it.each(['/dashboards', '/unknown'])('그 외 경로(%s)는 별 배경을 그대로 둔다', (path) => {
    const { container } = renderAt(path)
    expect(container.querySelector('.starfield')).toBeInTheDocument()
  })
})

describe('Layout 사이드바 목록 갱신', () => {
  it('로그인 상태에서 창 focus가 오면 planning을 다시 받는다', async () => {
    mocks.user = { id: 1 }
    mocks.get.mockResolvedValue({ data: { tasks: [], focusRecommendations: [] } })
    renderAt('/mypage')
    await act(async () => {})
    const planningCalls = () => mocks.get.mock.calls.filter(([url]) => url === '/dashboard/planning').length
    const before = planningCalls()
    expect(before).toBe(1)
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(planningCalls()).toBe(before + 1)
  })

  it('자동 갱신이 실패해도 사이드바 목록을 비우지 않고 silent로 요청한다', async () => {
    mocks.user = { id: 1 }
    mocks.get.mockResolvedValue({ data: { tasks: [{ taskId: 1 }], focusRecommendations: [] } })
    mocks.sidebarTasks = null
    renderAt('/mypage')
    await act(async () => {})
    mocks.get.mockClear()
    mocks.get.mockRejectedValue(new Error('down'))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(mocks.get).toHaveBeenCalledWith('/dashboard/planning', { silent: true })
    expect(mocks.sidebarTasks).toEqual([{ taskId: 1 }])
  })

  it('로그아웃 상태에서는 focus가 와도 받지 않는다', async () => {
    renderAt('/mypage')
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(mocks.get).not.toHaveBeenCalled()
  })
})

describe('Layout 공지 팝업과 화면 둘러보기 조율', () => {
  it('둘러보기가 진행 중이면 공지 팝업을 열지 않고, 둘러보기가 끝나면 바로 연다', async () => {
    mocks.user = { id: 1 }
    mocks.get.mockImplementation((url) => {
      if (url === '/notices/unread') {
        return Promise.resolve({
          data: [{ noticeId: 5, title: '새 업데이트 안내', content: '변경 내용입니다.', publishAt: '2026-12-10T09:00:00' }],
        })
      }
      return Promise.resolve({ data: { tasks: [], focusRecommendations: [] } })
    })
    setTourState(true, false)

    renderAt('/dashboard')
    await act(async () => {})
    expect(screen.queryByRole('dialog', { name: '공지사항' })).not.toBeInTheDocument()

    await act(async () => { setTourState(false, false) })
    expect(screen.getByRole('dialog', { name: '공지사항' })).toBeInTheDocument()
    expect(screen.getByText('새 업데이트 안내')).toBeInTheDocument()
  })

  it('첫 방문에도 옛 도움말 모달을 자동으로 열지 않는다', async () => {
    localStorage.removeItem('dumpit_help_seen')
    renderAt('/mypage')
    await act(async () => {})
    expect(screen.queryByRole('dialog', { name: /도움말/ })).not.toBeInTheDocument()
  })
})
