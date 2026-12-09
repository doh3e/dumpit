// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../components/WithdrawalPendingModal', () => ({ default: () => null }))
vi.mock('../hooks/useDocumentTitle', () => ({ default: () => {}, titleFor: (path) => path }))

// HomePage의 lazy()는 모듈마다 한 번 불러오고 결과를 붙잡는다 — 경우마다 모듈을 새로 읽는다
async function renderHome() {
  vi.resetModules()
  const { default: HomePage } = await import('./HomePage')
  return render(<MemoryRouter><HomePage /></MemoryRouter>)
}

async function expectLandingSurvives() {
  const region = screen.getByRole('region', { name: '체험판' })
  await waitFor(() => expect(region.querySelector('[aria-hidden="true"]')).toBeNull())
  expect(screen.getByRole('heading', { level: 1, name: '생각을 쏟아내면, AI가 정리해드려요' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Google로 시작하기' })).toBeInTheDocument()
  expect(within(region).getByRole('heading', { name: '로그인 전에 미리 체험해보세요' })).toBeInTheDocument()
  expect(within(region).queryByText('덤핏 체험')).toBeNull()
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.doUnmock('../components/landing/LandingSandbox')
  vi.restoreAllMocks()
})

describe('랜딩 체험판 실패', () => {
  it('체험판이 그리다 던져도 히어로와 "Google로 시작하기"는 남는다', async () => {
    vi.doMock('../components/landing/LandingSandbox', () => ({
      default: () => { throw new Error('체험판 오류') },
    }))
    await renderHome()
    await expectLandingSurvives()
  })

  it('체험판 조각을 못 불러와도(import 거부) 히어로와 "Google로 시작하기"는 남는다', async () => {
    vi.doMock('../components/landing/LandingSandbox', () => Promise.reject(new Error('Failed to fetch dynamically imported module')))
    await renderHome()
    await expectLandingSurvives()
  })
})
