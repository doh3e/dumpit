import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Header from './Header'
import Sidebar from './Sidebar'
import Footer from './Footer'
import StarField from '../StarField'
import SettingsModal from '../SettingsModal'
import HelpModal from '../HelpModal'
import NoticeModal from '../NoticeModal'
import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { watchSystemTheme } from '../../utils/theme'
import { watchSystemContrast } from '../../utils/a11y'
import useLiveRefresh from '../../hooks/useLiveRefresh'
import useDocumentTitle, { titleFor } from '../../hooks/useDocumentTitle'

const HELP_SEEN_KEY = 'dumpit_help_seen'
// 로그인 후 도트 화면에서는 다크 별 배경이 본문 사이로 흩어진 점처럼 보인다(확정 다크 시안엔 별이 없다).
const NO_STARFIELD = /^\/(dashboard|brain-dump|routines|ideas|shop|mypage|notices|help|settings|admin)(\/|$)/

export default function Layout() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  useDocumentTitle(titleFor(pathname))
  const [showSettings, setShowSettings] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [tasks, setTasks] = useState([])
  const [focusRecommendation, setFocusRecommendation] = useState(null)
  const [unreadNotices, setUnreadNotices] = useState([])
  const drawerOpenerRef = useRef(null)

  const fetchTasks = useCallback(() => {
    if (!user) {
      setTasks([])
      setFocusRecommendation(null)
      return
    }
    api.get('/dashboard/planning')
      .then((res) => {
        const data = res.data || {}
        setTasks(Array.isArray(data.tasks) ? data.tasks : [])
        setFocusRecommendation(data.focusRecommendations?.[0] || null)
      })
      .catch(() => {
        setTasks([])
        setFocusRecommendation(null)
      })
  }, [user])

  // 자동 갱신은 조용히, 실패하면 있던 목록을 둔다(명시적 조회는 위 fetchTasks가 비운다).
  const refreshQuietly = useCallback(() => {
    if (!user) return Promise.resolve()
    return api.get('/dashboard/planning', { silent: true })
      .then((res) => {
        const data = res.data || {}
        setTasks(Array.isArray(data.tasks) ? data.tasks : [])
        setFocusRecommendation(data.focusRecommendations?.[0] || null)
      })
      .catch(() => {})
  }, [user])

  useEffect(() => {
    if (!user) {
      setTasks([])
      setFocusRecommendation(null)
      setUnreadNotices([])
      return
    }

    fetchTasks()
    api.get('/notices/unread')
      .then((res) => setUnreadNotices(Array.isArray(res.data) ? res.data : []))
      .catch(() => setUnreadNotices([]))

    window.addEventListener('dumpit:tasks-updated', fetchTasks)
    return () => window.removeEventListener('dumpit:tasks-updated', fetchTasks)
  }, [fetchTasks, user])

  useLiveRefresh(refreshQuietly, { enabled: !!user })

  useEffect(() => {
    if (!localStorage.getItem(HELP_SEEN_KEY)) {
      setShowHelp(true)
    }
  }, [])

  useEffect(() => watchSystemTheme(), [])
  useEffect(() => watchSystemContrast(), [])

  const openDrawer = () => {
    drawerOpenerRef.current = document.activeElement
    setDrawerOpen(true)
  }

  const closeDrawer = () => {
    setDrawerOpen(false)
    // inert가 풀린 다음 프레임에 복귀해야 포커스가 body로 튕기지 않는다
    setTimeout(() => drawerOpenerRef.current?.focus?.(), 0)
  }

  const handleCloseHelp = () => {
    localStorage.setItem(HELP_SEEN_KEY, '1')
    setShowHelp(false)
  }

  const handleCloseNotice = async () => {
    const current = unreadNotices[0]
    if (!current) return
    setUnreadNotices((prev) => prev.slice(1))
    try {
      await api.post(`/notices/${current.noticeId}/read`)
    } catch {}
  }

  return (
    <div
      className="flex flex-col min-h-screen bg-skin"
      inert={drawerOpen || undefined}
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      <div id="a11y-announcer" role="status" aria-live="polite" aria-atomic="true" className="sr-only" />
      {!NO_STARFIELD.test(pathname) && <StarField />}
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] btn-retro">
        본문으로 건너뛰기
      </a>
      <Header onOpenDrawer={openDrawer} />
      <div className="relative z-10 flex flex-1">
        <Sidebar
          onOpenSettings={() => setShowSettings(true)}
          onOpenHelp={() => setShowHelp(true)}
          tasks={tasks}
          focusRecommendation={focusRecommendation}
          isDrawerOpen={drawerOpen}
          onCloseDrawer={closeDrawer}
        />
        <main id="main" tabIndex={-1} className="flex-1 min-w-0 p-4 sm:p-6 max-w-5xl mx-auto w-full">
          <Outlet />
        </main>
      </div>

      <Footer />

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {showHelp && <HelpModal onClose={handleCloseHelp} />}
      {unreadNotices[0] && <NoticeModal notice={unreadNotices[0]} onClose={handleCloseNotice} />}
    </div>
  )
}
