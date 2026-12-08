import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { NavLink } from 'react-router-dom'
import PomodoroTimer from '../PomodoroTimer'
import { useAuth } from '../../hooks/useAuth'
import PixelIcon from '../common/PixelIcon'
import PixelMark from '../common/PixelMark'
import { ANDROID_APP_URL, DESKTOP_APP_URL } from '../../constants/appLinks'

const MENU = [
  { label: '대시보드', path: '/dashboard' },
  { label: '브레인덤프', path: '/brain-dump' },
  { label: '루틴', path: '/routines' },
  { label: '아이디어', path: '/ideas' },
  { label: '상점', path: '/shop' },
  { label: '마이페이지', path: '/mypage' },
]

export default function Sidebar({ onOpenSettings, onOpenHelp, tasks, focusRecommendation, isDrawerOpen, onCloseDrawer }) {
  const { user } = useAuth()
  const scrollRef = useRef(null)
  const contentRef = useRef(null)
  const drawerRef = useRef(null)
  const [scrollHint, setScrollHint] = useState({ up: false, down: false })

  // 스크롤바를 숨긴 대신, 위/아래에 가려진 메뉴가 있으면 페이드로 알린다
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined

    const update = () => {
      const up = el.scrollTop > 4
      const down = el.scrollHeight - el.scrollTop - el.clientHeight > 4
      setScrollHint((prev) => (prev.up === up && prev.down === down ? prev : { up, down }))
    }

    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    if (contentRef.current) observer.observe(contentRef.current)
    return () => {
      el.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [])

  const handleNavClick = () => {
    if (onCloseDrawer) onCloseDrawer()
  }

  // 드로어는 Escape로도 닫힌다 (오버레이 클릭·X 버튼과 함께 세 번째 탈출구)
  useEffect(() => {
    if (!isDrawerOpen) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseDrawer?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isDrawerOpen, onCloseDrawer])

  useEffect(() => {
    if (isDrawerOpen) drawerRef.current?.focus()
  }, [isDrawerOpen])

  const menuClass = ({ isActive }) =>
    `sidebar-refined-menu-item flex items-center -ml-[10px] px-[10px] py-[7px] font-galmuri text-[.9375rem] ${
      isActive
        ? 'px-frame bg-primary-soft text-on-primary-soft font-bold [--px-c:var(--accent-soft)]'
        : 'text-dark hover:bg-chip'
    }`

  const subClass = ({ isActive }) =>
    `sidebar-refined-menu-item w-full flex items-center -ml-[10px] px-[10px] py-[7px] font-galmuri text-[.9375rem] ${
      isActive
        ? 'px-frame bg-primary-soft text-on-primary-soft font-bold [--px-c:var(--accent-soft)]'
        : 'text-dark hover:bg-chip'
    }`

  const appLinkClass =
    'sidebar-refined-menu-item flex items-center gap-2 text-sub hover:text-dark text-[.78125rem]'

  const renderSidebarContent = () => (
    <>
      <nav aria-label="주 메뉴" className="flex flex-col gap-1">
        {MENU.map(({ label, path }) => (
          <NavLink key={path} to={path} onClick={handleNavClick} className={menuClass}>
            {label}
          </NavLink>
        ))}

        {user?.isAdmin && (
          <NavLink to="/admin" onClick={handleNavClick} className={menuClass}>
            <PixelIcon name="setting" size={24} tone="mono" className="mr-2 flex-shrink-0" />
            관리자 페이지
          </NavLink>
        )}
      </nav>

      <div aria-hidden className="px-dots my-3" />

      <PomodoroTimer
        tasks={tasks}
        recommendedTaskId={focusRecommendation?.task?.taskId}
        compact
      />

      <div aria-hidden className="px-dots my-3" />

      <nav aria-label="보조 메뉴" className="flex flex-col gap-1">
        <NavLink to="/notices" onClick={handleNavClick} className={subClass}>
          공지사항
        </NavLink>
        <button
          type="button"
          onClick={() => { handleNavClick(); onOpenHelp?.() }}
          className="sidebar-refined-menu-item w-full flex items-center -ml-[10px] px-[10px] py-[7px] font-galmuri text-[.9375rem] text-dark hover:bg-chip"
        >
          도움말
        </button>
        <button
          type="button"
          onClick={() => { handleNavClick(); onOpenSettings?.() }}
          className="sidebar-refined-menu-item w-full flex items-center -ml-[10px] px-[10px] py-[7px] font-galmuri text-[.9375rem] text-dark hover:bg-chip"
        >
          설정
        </button>
      </nav>

      {(!window.dumpitDesktop || ANDROID_APP_URL) && (
        <>
          <div aria-hidden className="px-dots my-3" />
          <div className="flex flex-col gap-1">
            {!window.dumpitDesktop && (
              <a href={DESKTOP_APP_URL} target="_blank" rel="noreferrer" onClick={handleNavClick} className={appLinkClass}>
                <PixelIcon name="laptop" size={24} tone="mono" className="flex-shrink-0 text-sub" />
                데스크톱 앱 받기
              </a>
            )}
            {ANDROID_APP_URL && (
              <a href={ANDROID_APP_URL} target="_blank" rel="noreferrer" onClick={handleNavClick} className={appLinkClass}>
                <PixelIcon name="android" size={24} tone="mono" className="flex-shrink-0 text-sub" />
                안드로이드 앱 받기
              </a>
            )}
          </div>
        </>
      )}
    </>
  )

  return (
    <>
      {/* sticky: 본문이 길어져도 사이드바(설정·공지 포함)가 화면에 고정, 넘치면 내부 스크롤 */}
      <div className="hidden lg:block relative w-[204px] shrink-0 sticky top-20 self-start h-[calc(100vh-5rem)]">
        <aside
          ref={scrollRef}
          className="app-sidebar flex flex-col h-full overflow-y-auto scrollbar-none bg-chrome border-r-2 border-dotted border-[color:var(--px-dot)] pt-[22px] pb-5 pl-6 pr-[22px]"
        >
          <div ref={contentRef} className="flex min-h-full flex-col gap-1">
            {renderSidebarContent()}
          </div>
        </aside>
        {/* right-px: 사이드바 우측 보더 위는 덮지 않는다 */}
        <div
          aria-hidden
          className={`pointer-events-none absolute top-0 left-0 right-px h-8 sidebar-fade-top transition-opacity duration-200 ${
            scrollHint.up ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          aria-hidden
          className={`pointer-events-none absolute bottom-0 left-0 right-px h-10 sidebar-fade-bottom transition-opacity duration-200 flex items-end justify-center ${
            scrollHint.down ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <PixelMark name="chevron" size={12} className="mb-1 text-sub" />
        </div>
      </div>

      {/* body 포털: 본문 컨테이너(z-10) 스태킹 컨텍스트에 갇히면
          상단바(z-50)를 못 덮는다 */}
      {isDrawerOpen && createPortal(
        <div className="lg:hidden fixed inset-0 z-[60]" role="presentation" onClick={onCloseDrawer}>
          <div className="absolute inset-0 overlay-retro" />
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- 이 onClick은 stopPropagation 가드일 뿐이며 닫기의 키보드 동등 경로는 Escape 리스너다 */}
          <aside
            ref={drawerRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="메뉴"
            className="app-sidebar absolute left-0 top-0 bottom-0 w-64 bg-chrome border-r-2 border-dotted border-[color:var(--px-dot)] pt-[22px] pb-5 pl-6 pr-[22px] flex flex-col gap-1 overflow-y-auto scrollbar-none"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 명시적 닫기 버튼 — 오버레이 클릭만으론 닫는 법을 못 찾는 사용자 대비 */}
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="label-retro">메뉴</span>
              <button
                type="button"
                onClick={onCloseDrawer}
                className="sidebar-refined-menu-item w-11 h-11 flex items-center justify-center border border-chrome-line font-galmuri font-black text-sub text-xs hover:bg-chrome-line hover:text-dark"
                aria-label="메뉴 닫기"
              >
                X
              </button>
            </div>
            {renderSidebarContent()}
          </aside>
        </div>,
        document.body
      )}
    </>
  )
}
