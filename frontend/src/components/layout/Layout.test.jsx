// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Layout from './Layout'

vi.mock('./Header', () => ({ default: () => null }))
vi.mock('./Sidebar', () => ({ default: () => null }))
vi.mock('./Footer', () => ({ default: () => null }))
const mocks = vi.hoisted(() => ({ user: null, get: vi.fn() }))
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

beforeEach(() => {
  mocks.user = null
  mocks.get.mockReset()
  localStorage.setItem('dumpit_help_seen', '1')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('Layout 별 배경', () => {
  it.each(['/dashboard', '/dashboard/'])('대시보드(%s)에는 별 배경을 그리지 않는다', (path) => {
    const { container } = renderAt(path)
    expect(screen.getByText('본문')).toBeInTheDocument()
    expect(container.querySelector('.starfield')).toBeNull()
  })

  it.each(['/brain-dump', '/routines', '/mypage', '/dashboards'])('다른 화면(%s)은 별 배경을 그대로 둔다', (path) => {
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

  it('로그아웃 상태에서는 focus가 와도 받지 않는다', async () => {
    renderAt('/mypage')
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(mocks.get).not.toHaveBeenCalled()
  })
})
