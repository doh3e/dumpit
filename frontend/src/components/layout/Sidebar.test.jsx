/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Sidebar from './Sidebar'
import * as appLinks from '../../constants/appLinks'
import { PIXEL_ICONS } from '../../assets/pixel/icons.generated'

let authValue
const { pomodoroMock } = vi.hoisted(() => ({ pomodoroMock: vi.fn() }))
const stylesheet = postcss.parse(readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8'))

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => authValue,
}))

vi.mock('../../constants/appLinks', () => ({
  DESKTOP_APP_URL: 'https://example.test/dumpit-setup.exe',
  ANDROID_APP_URL: 'https://play.google.com/store/apps/details?id=kr.dumpit.mobile',
}))

vi.mock('../PomodoroTimer', () => ({
  default: (props) => {
    pomodoroMock(props)
    return <div data-testid="pomodoro-timer">타이머</div>
  },
}))

function cssDeclarationsFor(selector, root = stylesheet) {
  let match
  root.walkRules((rule) => {
    if (!match && rule.selectors.includes(selector)) match = rule
  })
  expect(match, `${selector} CSS 규칙`).toBeTruthy()
  return Object.fromEntries(
    match.nodes
      .filter((node) => node.type === 'decl')
      .map(({ prop, value }) => [prop, value]),
  )
}

function renderSidebar({ initialEntry = '/dashboard', user = { isAdmin: false }, ...props } = {}) {
  authValue = { user }
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Sidebar
        tasks={[]}
        focusRecommendation={null}
        isDrawerOpen={false}
        onCloseDrawer={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  )
}

describe('Sidebar', () => {
  beforeEach(() => {
    class ResizeObserverMock {
      observe = vi.fn()
      disconnect = vi.fn()
    }
    globalThis.ResizeObserver = ResizeObserverMock
    window.dumpitDesktop = false
    pomodoroMock.mockClear()
  })

  afterEach(() => {
    cleanup()
    delete globalThis.ResizeObserver
    delete window.dumpitDesktop
    vi.restoreAllMocks()
  })

  it('메뉴 순서와 이름이 설계 §4.2와 같다', () => {
    renderSidebar({ initialEntry: '/ideas' })

    const nav = screen.getByRole('navigation', { name: '주 메뉴' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['대시보드', '브레인덤프', '루틴', '아이디어', '상점', '마이페이지'])
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/dashboard', '/brain-dump', '/routines', '/ideas', '/shop', '/mypage'])
    expect(within(nav).getByRole('link', { name: '아이디어' })).toHaveAttribute('aria-current', 'page')
  })

  it('/mypage/stats에서도 사이드바 마이페이지 메뉴가 선택 표시를 유지한다', () => {
    renderSidebar({ initialEntry: '/mypage/stats' })

    const nav = screen.getByRole('navigation', { name: '주 메뉴' })
    const mypageLink = within(nav).getByRole('link', { name: '마이페이지' })
    expect(mypageLink).toHaveAttribute('aria-current', 'page')
    expect(mypageLink).toHaveClass('bg-primary-soft', 'text-on-primary-soft', 'font-bold')
  })

  it('선택 메뉴는 옅은 대표색 바탕·진한 글자, 비활성은 본문색이다', () => {
    renderSidebar({ initialEntry: '/ideas' })

    const nav = screen.getByRole('navigation', { name: '주 메뉴' })
    expect(within(nav).getByRole('link', { name: '아이디어' })).toHaveClass('bg-primary-soft', 'text-on-primary-soft', 'font-bold')
    const idle = within(nav).getByRole('link', { name: '대시보드' })
    expect(idle).toHaveClass('text-dark')
    expect(idle).not.toHaveClass('bg-primary-soft')
    expect(nav.textContent).not.toMatch(/[▶▼]/)
  })

  it('보조 메뉴 nav에 공지사항·도움말·설정이 있고 도움말·설정 모두 NavLink 선택 표시된다', () => {
    const { unmount } = renderSidebar({ initialEntry: '/settings' })

    const sub = screen.getByRole('navigation', { name: '보조 메뉴' })
    expect(within(sub).getByRole('link', { name: '공지사항' })).toHaveAttribute('href', '/notices')
    const helpLink = within(sub).getByRole('link', { name: '도움말' })
    expect(helpLink).toHaveAttribute('href', '/help')
    const settingsLink = within(sub).getByRole('link', { name: '설정' })
    expect(settingsLink).toHaveAttribute('href', '/settings')
    expect(settingsLink).toHaveAttribute('aria-current', 'page')
    expect(settingsLink).toHaveClass('bg-primary-soft', 'text-on-primary-soft', 'font-bold')

    unmount()
    renderSidebar({ initialEntry: '/help' })
    const helpSub = screen.getByRole('navigation', { name: '보조 메뉴' })
    const activeHelp = within(helpSub).getByRole('link', { name: '도움말' })
    expect(activeHelp).toHaveAttribute('aria-current', 'page')
    expect(activeHelp).toHaveClass('bg-primary-soft', 'text-on-primary-soft', 'font-bold')
  })

  it('데스크톱 앱에서는 데스크톱 앱 받기를 숨기고 안드로이드 링크는 계속 보인다', () => {
    const { unmount } = renderSidebar()
    expect(screen.getByRole('link', { name: '데스크톱 앱 받기' })).toHaveAttribute('href', appLinks.DESKTOP_APP_URL)
    unmount()

    window.dumpitDesktop = true
    renderSidebar()
    expect(screen.queryByRole('link', { name: '데스크톱 앱 받기' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '안드로이드 앱 받기' })).toBeInTheDocument()
  })

  it('구역 순서는 주 메뉴, 구분, 플레이어, 구분, 보조 메뉴, 구분, 앱 받기이고 앱 받기 묶음은 맨 아래에 붙는다', () => {
    const { container } = renderSidebar()
    const root = container.querySelector('aside > div')
    const kids = [...root.children]
    const kind = (el) => {
      if (el.matches('nav[aria-label="주 메뉴"]')) return 'main'
      if (el.matches('nav[aria-label="보조 메뉴"]')) return 'sub'
      if (el.querySelector('[data-testid="pomodoro-timer"]') || el.matches('[data-testid="pomodoro-timer"]')) return 'player'
      if (el.classList.contains('px-dots')) return 'dots'
      if (el.querySelector('a[href="' + appLinks.DESKTOP_APP_URL + '"]')) return 'apps'
      return '?'
    }
    expect(kids.map(kind)).toEqual(['main', 'dots', 'player', 'dots', 'sub', 'apps'])
    const apps = kids[5]
    expect(apps).toHaveClass('mt-auto')
    expect(apps.firstElementChild).toHaveClass('px-dots')
  })

  it('드로어에서도 앱 받기 묶음이 mt-auto로 맨 아래에 붙는다', () => {
    renderSidebar({ isDrawerOpen: true })
    const drawer = screen.getByRole('dialog', { name: '메뉴' })
    const group = within(drawer).getByRole('link', { name: '데스크톱 앱 받기' }).closest('.mt-auto')
    expect(group).not.toBeNull()
    expect(group.parentElement).toBe(drawer)
    expect(drawer.lastElementChild).toBe(group)
  })

  it('안드로이드 앱 받기는 Play 스토어로 새 탭에서 열리고 android 아이콘을 쓴다', () => {
    renderSidebar()
    const link = screen.getByRole('link', { name: '안드로이드 앱 받기' })
    expect(link).toHaveAttribute('href', 'https://play.google.com/store/apps/details?id=kr.dumpit.mobile')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toMatch(/noreferrer/)
    expect(link.querySelector('svg path')).toHaveAttribute('d', PIXEL_ICONS.android.line)
  })

  it('안드로이드 주소가 없으면 안드로이드 앱 받기를 숨긴다', () => {
    vi.spyOn(appLinks, 'ANDROID_APP_URL', 'get').mockReturnValue(null)
    renderSidebar()
    expect(screen.queryByRole('link', { name: '안드로이드 앱 받기' })).not.toBeInTheDocument()
  })

  it('관리자에게만 관리자 페이지 경로를 제공한다', () => {
    const { unmount } = renderSidebar({ user: { isAdmin: false } })
    expect(screen.queryByRole('link', { name: /관리자 페이지/ })).not.toBeInTheDocument()

    unmount()
    renderSidebar({ user: { isAdmin: true } })
    expect(screen.getByRole('link', { name: /관리자 페이지/ })).toHaveAttribute('href', '/admin')
  })

  it('도움말·설정 링크 클릭과 닫기 버튼·Escape 탈출구가 드로어를 닫는다', () => {
    const onCloseDrawer = vi.fn()
    renderSidebar({ isDrawerOpen: true, onCloseDrawer })

    const drawer = screen.getByRole('dialog', { name: '메뉴' })
    expect(drawer).toHaveFocus()

    fireEvent.click(within(drawer).getByRole('link', { name: '도움말' }))
    expect(onCloseDrawer).toHaveBeenCalledTimes(1)

    fireEvent.click(within(drawer).getByRole('link', { name: '설정' }))
    expect(onCloseDrawer).toHaveBeenCalledTimes(2)

    fireEvent.click(within(drawer).getByRole('button', { name: '메뉴 닫기' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCloseDrawer).toHaveBeenCalledTimes(4)
  })

  it('메뉴 선택도 드로어 닫기 콜백을 호출한다', () => {
    const onCloseDrawer = vi.fn()
    renderSidebar({ isDrawerOpen: true, onCloseDrawer })

    const drawer = screen.getByRole('dialog', { name: '메뉴' })
    fireEvent.click(within(drawer).getByRole('link', { name: '브레인덤프' }))
    expect(onCloseDrawer).toHaveBeenCalledOnce()
  })

  it('추천 할 일과 전체 할 일 목록을 플레이어에 그대로 전달한다', () => {
    const tasks = [
      { taskId: 7, title: '발표 초안' },
      { taskId: 8, title: '빨래 널기' },
    ]
    renderSidebar({ tasks, focusRecommendation: { task: tasks[0] } })

    expect(pomodoroMock).toHaveBeenLastCalledWith({ tasks, recommendedTaskId: 7 })
  })

  it('사이드바에 행성 로고 이미지가 없다', () => {
    renderSidebar()

    expect(screen.queryByRole('img', { name: '덤핏' })).not.toBeInTheDocument()
    expect(document.querySelector('img[src*="logo"]')).toBeNull()
  })

  it('메뉴 항목은 Galmuri와 최소 44px 조작 영역을 사용하고 색만 전환한다', () => {
    renderSidebar()

    const nav = screen.getByRole('navigation', { name: '주 메뉴' })
    const dashboard = within(nav).getByRole('link', { name: '대시보드' })
    expect(dashboard).toHaveClass('sidebar-refined-menu-item', 'font-galmuri')
    expect(dashboard).not.toHaveClass('transition-all')
    expect(screen.queryByText('뽀모도로')).not.toBeInTheDocument()

    expect(cssDeclarationsFor('.sidebar-refined-menu-item')).toMatchObject({
      'min-height': 'max(44px, 2.75rem)',
      'min-width': 'max(44px, 2.75rem)',
      transition: 'background-color 80ms ease, color 80ms ease',
    })
    expect(cssDeclarationsFor('.sidebar-refined-menu-item')).not.toHaveProperty('border-radius')

    let reducedMotion
    stylesheet.walkAtRules('media', (rule) => {
      if (!rule.params.includes('prefers-reduced-motion')) return
      rule.walkRules((nestedRule) => {
        if (nestedRule.selectors.includes('.sidebar-refined-menu-item')) reducedMotion = rule
      })
    })
    expect(cssDeclarationsFor('.sidebar-refined-menu-item', reducedMotion)).toMatchObject({ transition: 'none' })
  })
})
