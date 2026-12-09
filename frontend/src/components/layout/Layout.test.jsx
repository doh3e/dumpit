// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Layout from './Layout'

vi.mock('./Header', () => ({ default: () => null }))
vi.mock('./Sidebar', () => ({ default: () => null }))
vi.mock('./Footer', () => ({ default: () => null }))
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: null }) }))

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
