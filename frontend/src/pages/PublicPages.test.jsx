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

    expect(screen.getByRole('heading', { level: 1, name: '머릿속 일을 적으면, 할 일로 정리해 줘요' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '덤핏' })).toBeInTheDocument()
    expect(screen.getByText('그냥 적어 두기만 하세요')).toBeInTheDocument()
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
    expect(screen.getByRole('heading', { name: '로그인 전 미리 보기' })).toBeInTheDocument()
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
    expect(await within(region).findByRole('button', { name: '1단계 브레인덤프' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(region).getByText('덤핏 체험')).toBeInTheDocument()
  })

  it('로그인 실패는 상자 없이 알림 글자로 알린다', () => {
    renderPage(<HomePage />, '/?error=oauth')
    expect(screen.getByRole('alert')).toHaveTextContent('로그인에 실패했어요. 다시 시도해주세요.')
  })

  it.each([
    { Page: PrivacyPage, path: '/privacy', title: '개인정보처리방침', policy: true },
    { Page: TermsPage, path: '/terms', title: '서비스 이용약관', policy: true },
    { Page: AccountDeletionPage, path: '/account-deletion', title: '계정 및 데이터 삭제', policy: false },
  ])('$title의 제목·홈 링크·문서 탭을 제공한다', ({ Page, path, title }) => {
    renderPage(<Page />, path)

    expect(screen.getByRole('heading', { name: title, level: 1 })).toHaveClass('font-galmuri text-2xl font-bold text-dark')
    expect(screen.getByRole('link', { name: '← 홈으로' })).toHaveAttribute('href', '/')
    const tabs = screen.getByRole('navigation', { name: '정책 문서' })
    expect(within(tabs).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/terms', '/privacy', '/account-deletion'])
    const current = within(tabs).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveAttribute('href', path)
  })

  it.each([
    { Page: PrivacyPage, path: '/privacy' },
    { Page: TermsPage, path: '/terms' },
  ])('$path는 공고일·시행일·요약·목차·부칙을 갖춘다', ({ Page, path }) => {
    const { container } = renderPage(<Page />, path)

    const meta = container.querySelector('dl.legal-meta')
    expect(within(meta).getByText('공고일').nextElementSibling).toHaveTextContent('2026년 12월 4일')
    expect(within(meta).getByText('시행일').nextElementSibling).toHaveTextContent('2026년 12월 11일')
    expect(container.querySelector('aside.px-frame')).toHaveTextContent('이번 개정의 주요 내용')

    const sections = [...container.querySelectorAll('section[id^="article-"]')]
    const tocLinks = [...container.querySelectorAll('.legal-toc-side a')]
    expect(sections.length).toBeGreaterThan(0)
    expect(tocLinks).toHaveLength(sections.length)
    tocLinks.forEach((a) => {
      const target = container.querySelector(a.getAttribute('href'))
      expect(target?.tagName).toBe('SECTION')
    })
    expect(container.querySelectorAll('.legal-toc-fold a')).toHaveLength(sections.length)

    const addendum = sections.find((s) => s.querySelector('h2')?.textContent === '부칙')
    expect(addendum).toHaveTextContent('2026년 12월 11일부터 시행')
  })

  it('계정 삭제 안내는 공고일·요약 없이 목차와 개인정보처리방침 링크를 유지한다', () => {
    const { container } = renderPage(<AccountDeletionPage />, '/account-deletion')
    expect(container.querySelector('dl.legal-meta')).toBeNull()
    expect(container.querySelector('aside')).toBeNull()
    expect(container.querySelectorAll('.legal-toc-side a')).toHaveLength(5)
    const body = container.querySelector('.legal-sections')
    expect(within(body).getByRole('link', { name: '개인정보처리방침' })).toHaveAttribute('href', '/privacy')
    expect(container).not.toHaveTextContent(/브레인덤프는 직접 삭제/)
    expect(container).not.toHaveTextContent('브레인덤프는 웹사이트와 앱에서')
    expect(container).toHaveTextContent('웹사이트: 설정 → 계정 → 회원 탈퇴')
  })

  it('개인정보처리방침과 이용약관은 설정 → 계정 → 회원 탈퇴 경로와 2026-12-14 경미 수정 이력을 포함한다', () => {
    const { container: privacyContainer } = renderPage(<PrivacyPage />, '/privacy')
    expect(privacyContainer).toHaveTextContent('설정 → 계정 → 회원 탈퇴')
    expect(privacyContainer).toHaveTextContent('2026-12-14')
    expect(privacyContainer).toHaveTextContent('회원 탈퇴 메뉴 위치 안내 수정')
    cleanup()

    const { container: termsContainer } = renderPage(<TermsPage />, '/terms')
    expect(termsContainer).toHaveTextContent('설정 → 계정 → 회원 탈퇴')
    expect(termsContainer).toHaveTextContent('2026-12-14')
    expect(termsContainer).toHaveTextContent('회원 탈퇴 메뉴 위치 안내 수정')
  })
})
