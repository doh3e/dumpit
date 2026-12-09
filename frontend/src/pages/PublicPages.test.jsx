/* @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HomePage from './HomePage'
import PrivacyPage from './PrivacyPage'
import TermsPage from './TermsPage'
import AccountDeletionPage from './AccountDeletionPage'

vi.mock('../components/WithdrawalPendingModal', () => ({ default: () => null }))
vi.mock('../hooks/useDocumentTitle', () => ({
  default: () => {},
  titleFor: (path) => path,
}))

function renderPage(page, initialEntry = '/') {
  return render(<MemoryRouter initialEntries={[initialEntry]}>{page}</MemoryRouter>)
}

describe('공개 페이지', () => {
  afterEach(cleanup)

  it('로그인 화면의 카피·기능 줄·정책 링크 목적지를 제공한다', () => {
    renderPage(<HomePage />)

    expect(screen.getByRole('heading', { level: 1, name: '생각을 쏟아내면, AI가 정리해드려요' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '덤핏' })).toBeInTheDocument()
    expect(screen.getByText('그냥 다 쏟아내세요!')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Google로 시작하기' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: '서비스 이용약관' })).toEqual(
      expect.arrayContaining([expect.objectContaining({ pathname: '/terms' })]),
    )
    expect(screen.getAllByRole('link', { name: /개인정보.*처리방침/ })).toEqual(
      expect.arrayContaining([expect.objectContaining({ pathname: '/privacy' })]),
    )
    const features = screen.getByRole('list', { name: '기능' })
    expect(within(features).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '대시보드', '브레인덤프', '아이디어', '루틴', '마이페이지',
    ])
    expect(screen.queryByText(/브레인 덤프/)).toBeNull()
    expect(screen.getByRole('region', { name: '체험판' })).toHaveAttribute('id', 'sandbox')
    expect(screen.getByRole('heading', { name: '로그인 전에 미리 체험해보세요' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '문의하기' })).toHaveAttribute('href', 'mailto:dumpitadmin@gmail.com')
  })

  it('400px 미만에서는 행성 로고를 ×2(224px)로 그린다', () => {
    const original = window.matchMedia
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
    try {
      renderPage(<HomePage />)
      expect(screen.getByRole('img', { name: '덤핏' })).toHaveAttribute('width', '224')
      cleanup()
      window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
      renderPage(<HomePage />)
      expect(screen.getByRole('img', { name: '덤핏' })).toHaveAttribute('width', '336')
    } finally {
      window.matchMedia = original
    }
  })

  it('체험판은 따로 불러와 체험판 구역 안에 그린다', async () => {
    renderPage(<HomePage />)
    const region = screen.getByRole('region', { name: '체험판' })
    expect(await within(region).findByRole('button', { name: '1단계 쏟아내기' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(region).getByText('덤핏 체험')).toBeInTheDocument()
  })

  it('로그인 실패는 상자 없이 알림 글자로 알린다', () => {
    renderPage(<HomePage />, '/?error=oauth')
    expect(screen.getByRole('alert')).toHaveTextContent('로그인에 실패했어요. 다시 시도해주세요.')
  })

  it.each([
    { Page: PrivacyPage, path: '/privacy', title: '개인정보처리방침' },
    { Page: TermsPage, path: '/terms', title: '서비스 이용약관' },
    { Page: AccountDeletionPage, path: '/account-deletion', title: '계정 및 데이터 삭제' },
  ])('$title의 제목과 홈 링크를 유지한 refined 정책 표면을 제공한다', ({ Page, path, title }) => {
    renderPage(<Page />, path)

    expect(screen.getByRole('heading', { name: title, level: 1 })).toHaveClass('page-refined-heading')
    expect(screen.getByRole('link', { name: '← 홈으로' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('heading', { name: title }).closest('.surface-refined')).toBeInTheDocument()
  })

  it('계정 삭제 안내의 개인정보처리방침 링크 목적지를 유지한다', () => {
    renderPage(<AccountDeletionPage />, '/account-deletion')
    expect(screen.getByRole('link', { name: '개인정보처리방침' })).toHaveAttribute('href', '/privacy')
  })
})
