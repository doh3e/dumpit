/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Header from './Header'

let authValue
let aiUsageValue
const stylesheet = postcss.parse(readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8'))

function cssDeclarationsFor(selector) {
  let match
  stylesheet.walkRules((rule) => {
    if (!match && rule.selectors.includes(selector)) match = rule
  })
  expect(match, `${selector} CSS 규칙`).toBeTruthy()
  return Object.fromEntries(
    match.nodes
      .filter((node) => node.type === 'decl')
      .map(({ prop, value }) => [prop, value]),
  )
}

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => authValue,
}))

vi.mock('../../hooks/useAiUsage', () => ({
  default: () => aiUsageValue,
}))

vi.mock('../DeadlineNudgeMenu', () => ({
  default: ({ variant = 'pill' }) => (
    <button type="button" data-testid={`deadline-${variant}`}>마감 알림</button>
  ),
}))

function renderHeader(props = {}) {
  return render(
    <MemoryRouter>
      <Header {...props} />
    </MemoryRouter>,
  )
}

describe('Header', () => {
  beforeEach(() => {
    authValue = {
      user: { coins: 420, name: '테스트', email: 'local@example.test' },
      logout: vi.fn(),
    }
    aiUsageValue = {
      usage: { used: 32, remaining: 68, limit: 100 },
      loading: false,
    }
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('머리줄에는 로고·에너지·코인·계정만 있다', () => {
    renderHeader()

    const ai = screen.getByRole('button', { name: 'AI 사용량 68/100' })
    const coin = screen.getByRole('button', { name: '보유 코인 420개' })

    expect(ai).toHaveAttribute('type', 'button')
    expect(coin).toHaveAttribute('type', 'button')
    expect(ai).toHaveTextContent('68/100')
    expect(ai).not.toHaveTextContent('AI')
    expect(coin).toHaveTextContent('420')
    expect(screen.getByRole('button', { name: '계정 메뉴' })).toBeInTheDocument()
    expect(screen.queryByText('BETA')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '도움말' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '설정' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('deadline-pill')).not.toBeInTheDocument()
    expect(document.querySelector('header img')).toBeNull()
  })

  it('로고는 md 이상 2배(170×58), 미만 1배(85×29) 도트 로고다', () => {
    renderHeader()

    const link = screen.getByRole('link', { name: '덤핏' })
    expect(link).toHaveAttribute('href', '/dashboard')
    const svgs = [...link.querySelectorAll('svg')]
    expect(svgs).toHaveLength(2)
    const [small, big] = svgs
    expect(small).toHaveAttribute('width', '85')
    expect(small).toHaveAttribute('height', '29')
    expect(small).toHaveClass('md:hidden')
    expect(big).toHaveAttribute('width', '170')
    expect(big).toHaveAttribute('height', '58')
    expect(big).toHaveClass('hidden', 'md:block')
  })

  it('프로필 이미지 크기와 무관하게 헤더 아이콘 및 계정 버튼 크기를 고정한다', () => {
    expect(cssDeclarationsFor('.header-refined-icon-button')).toMatchObject({
      width: 'max(44px, 2.75rem)',
      height: 'max(44px, 2.75rem)',
    })
    expect(cssDeclarationsFor('.header-refined-account-button')).toMatchObject({
      width: 'max(44px, 2.75rem)',
      height: 'max(44px, 2.75rem)',
    })
  })

  it('머리줄 CSS는 360px에서 넘치지 않게 좁은 폭 간격을 줄인다', () => {
    expect(cssDeclarationsFor('.header-refined-inner')).toMatchObject({ 'min-width': '0' })
    expect(cssDeclarationsFor('.header-refined-actions')).toMatchObject({ 'min-width': '0' })
  })

  it.each([
    [50, 'text-dark'],
    [49, 'text-warn'],
    [20, 'text-warn'],
    [19, 'text-danger'],
  ])('AI 잔여 %i점 색 단계는 %s', (remaining, cls) => {
    aiUsageValue = { usage: { used: 100 - remaining, remaining, limit: 100 }, loading: false }
    renderHeader()

    const ai = screen.getByRole('button', { name: `AI 사용량 ${remaining}/100` })
    expect(within(ai).getByText(String(remaining))).toHaveClass(cls)
  })

  it('AI 사용량 미수신이면 text-sub', () => {
    aiUsageValue = { usage: null, loading: false }
    renderHeader()

    expect(screen.getByText('-')).toHaveClass('text-sub')
  })

  it('AI 잔여 0점이면 안내 팝업의 숫자가 위험색이다', () => {
    aiUsageValue = { usage: { used: 100, remaining: 0, limit: 100 }, loading: false }
    renderHeader()

    fireEvent.click(screen.getByRole('button', { name: 'AI 사용량 0/100' }))
    const popover = screen.getByText('브레인덤프 분석').closest('[id]')
    expect(within(popover).getByText('0')).toHaveClass('text-danger')
  })

  it('AI 비용 표는 브레인덤프·아이디어 분석 문구를 쓴다', () => {
    renderHeader()

    fireEvent.click(screen.getByRole('button', { name: 'AI 사용량 68/100' }))
    expect(screen.getByText('브레인덤프 분석')).toBeInTheDocument()
    expect(screen.getByText('아이디어 분석')).toBeInTheDocument()
    expect(screen.queryByText('아이디어 덤프 분석')).not.toBeInTheDocument()
  })

  it('AI 안내를 클릭해 열고 Escape로 닫는다', () => {
    renderHeader()

    const ai = screen.getByRole('button', { name: 'AI 사용량 68/100' })
    fireEvent.click(ai)

    expect(ai).toHaveAttribute('aria-expanded', 'true')
    const popover = screen.getByText('브레인덤프 분석').closest('[id]')
    expect(popover).toBeInTheDocument()
    expect(popover).toHaveClass('px-pop')
    expect(ai).toHaveAttribute('aria-controls', popover.id)
    expect(ai.contains(popover)).toBe(false)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(ai).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('브레인덤프 분석')).not.toBeInTheDocument()
  })

  it('AI와 코인 안내는 하나만 열리고 외부 클릭으로 닫힌다', () => {
    renderHeader()

    const ai = screen.getByRole('button', { name: 'AI 사용량 68/100' })
    const coin = screen.getByRole('button', { name: '보유 코인 420개' })

    fireEvent.click(ai)
    fireEvent.click(coin)

    expect(ai).toHaveAttribute('aria-expanded', 'false')
    expect(coin).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByText('브레인덤프 분석')).not.toBeInTheDocument()
    expect(screen.getByText(/코인샵에서/)).toBeInTheDocument()

    fireEvent.mouseDown(document.body)
    expect(coin).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/코인샵에서/)).not.toBeInTheDocument()
  })

  it.each([
    [true, 'AI 사용량 확인 중'],
    [false, 'AI 사용량 확인 불가'],
  ])('사용량 미수신 상태를 0으로 바꾸지 않고 구분한다: loading=%s', (loading, label) => {
    aiUsageValue = { usage: null, loading }
    renderHeader()

    const ai = screen.getByRole('button', { name: label })
    expect(ai).toHaveTextContent('-')
    expect(ai).not.toHaveTextContent('0')
  })

  it('AI 잔여량 0과 코인의 음수 및 긴 숫자를 그대로 표시한다', () => {
    aiUsageValue = { usage: { used: 100, remaining: 0, limit: 100 }, loading: false }
    authValue.user.coins = -5
    const { unmount } = renderHeader()

    expect(screen.getByRole('button', { name: 'AI 사용량 0/100' })).toHaveTextContent('0')
    expect(screen.getByRole('button', { name: '보유 코인 -5개' })).toHaveTextContent('-5')

    unmount()
    authValue.user.coins = 1234567
    renderHeader()
    expect(screen.getByRole('button', { name: '보유 코인 1234567개' })).toHaveTextContent('1234567')
  })

  it('메뉴 열기 콜백을 부른다', () => {
    const onOpenDrawer = vi.fn()
    renderHeader({ onOpenDrawer })

    fireEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    expect(onOpenDrawer).toHaveBeenCalledOnce()
  })

  it('계정 메뉴에 마감 알림 카드가 있다', () => {
    renderHeader()

    fireEvent.click(screen.getByRole('button', { name: '계정 메뉴' }))
    expect(screen.getByText('local@example.test')).toBeInTheDocument()
    expect(screen.getByTestId('deadline-mobile-card')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '마이페이지' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '로그아웃' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /AI 사용량/ })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /보유 코인/ })).toHaveLength(1)
  })
})
