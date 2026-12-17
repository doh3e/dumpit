import { useState, useRef, useEffect, useId } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import DeadlineNudgeMenu from '../DeadlineNudgeMenu'
import useAiUsage from '../../hooks/useAiUsage'
import useDeadlineNudges from '../../hooks/useDeadlineNudges'
import PixelIcon from '../common/PixelIcon'
import PixelLogo from '../common/PixelLogo'

const AI_COST_ROWS = [
  ['일일 총 한도', '100점', true],
  ['태스크 추가 및 AI 분석', '1점', false],
  ['우선순위 재분석', '1점', false],
  ['서브태스크 제안', '3점', false],
  ['브레인덤프 분석', '5점', false],
  ['아이디어 분석', '5점', false],
  ['아이디어를 태스크로 변환', '1점', false],
  ['그 외 모든 활동', '무료', false],
]

export default function Header({ onOpenDrawer }) {
  const { user, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [openResource, setOpenResource] = useState(null)
  const menuRef = useRef(null)
  const resourcesRef = useRef(null)
  const accountMenuId = useId()
  const aiPopoverId = useId()
  const urgentId = useId()
  const accountButtonRef = useRef(null)
  const accountPanelRef = useRef(null)
  const coinPopoverId = useId()
  const { usage, loading } = useAiUsage()
  const { nudges, urgentCount } = useDeadlineNudges()

  // 코인 증가 시 배지 바운스 + 숫자 카운트업 (보상 모션 2)
  const coins = user?.coins ?? 0
  const prevCoins = useRef(coins)
  const [displayCoins, setDisplayCoins] = useState(coins)
  const [coinPop, setCoinPop] = useState(false)
  useEffect(() => {
    const from = prevCoins.current
    prevCoins.current = coins
    if (coins === from) { setDisplayCoins(coins); return undefined }
    if (coins < from || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplayCoins(coins)
      return undefined
    }
    setCoinPop(true)
    const start = performance.now()
    let raf
    const tick = (now) => {
      const p = Math.min((now - start) / 300, 1)
      setDisplayCoins(Math.round(from + (coins - from) * p))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const t = setTimeout(() => setCoinPop(false), 450)
    return () => { cancelAnimationFrame(raf); clearTimeout(t) }
  }, [coins])

  useEffect(() => {
    if (!menuOpen) return
    accountPanelRef.current?.querySelector('a[href], button')?.focus()
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false)
      }
    }
    const handleKey = (e) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      accountButtonRef.current?.focus()
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => { document.removeEventListener('mousedown', handleClick); document.removeEventListener('keydown', handleKey) }
  }, [menuOpen])

  const closeMenuToButton = () => {
    setMenuOpen(false)
    accountButtonRef.current?.focus()
  }

  useEffect(() => {
    if (!openResource) return
    const handleClick = (event) => {
      if (resourcesRef.current && !resourcesRef.current.contains(event.target)) {
        setOpenResource(null)
      }
    }
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpenResource(null)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [openResource])

  const toggleResource = (resource) => {
    setMenuOpen(false)
    setOpenResource((current) => current === resource ? null : resource)
  }

  // 대표색은 테마마다 달라 경고 의미가 없어 위험색 고정
  const aiColor = usage === null
    ? 'text-sub'
    : usage.remaining >= 50
    ? 'text-dark'
    : usage.remaining >= 20
    ? 'text-warn'
    : 'text-danger'
  const aiLabel = usage
    ? `AI 사용량 ${usage.remaining}/${usage.limit}`
    : loading
      ? 'AI 사용량 확인 중'
      : 'AI 사용량 확인 불가'

  return (
    <header className="app-header sticky top-0 z-50 bg-chrome">
      <div className="px-header-inner">
        <div className="px-header-brand">
          <button
            type="button"
            data-tour="menu-button"
            onClick={onOpenDrawer}
            className="px-header-icon-button px-hit text-dark lg:hidden"
            aria-label="메뉴 열기"
          >
            <PixelIcon name="menu" size={24} tone="mono" />
          </button>
          <Link to="/dashboard" className="flex items-center shrink-0">
            {/* 두 배율을 모두 그리고 CSS로 고른다. 이름은 앞쪽 하나만 갖는다 */}
            <PixelLogo variant="text" scale={1} className="md:hidden" />
            <PixelLogo variant="text" scale={2} title={null} className="hidden md:block" />
          </Link>
        </div>

        <div className="px-header-actions">
          <div className="px-header-resources" ref={resourcesRef}>
            <button
              type="button"
              className="px-header-resource-button px-hit"
              aria-label={aiLabel}
              aria-expanded={openResource === 'ai'}
              aria-controls={aiPopoverId}
              onClick={() => toggleResource('ai')}
            >
              <PixelIcon name="energy" size={24} />
              <span className={`font-dungeon text-[.875rem] leading-none ${aiColor}`}>
                {usage ? usage.remaining : '-'}
                {usage && <span className="hidden sm:inline">/{usage.limit}</span>}
              </span>
            </button>

            <button
              type="button"
              className={`px-header-resource-button px-hit ${coinPop ? 'coin-bounce' : ''}`}
              aria-label={`보유 코인 ${displayCoins}개`}
              aria-expanded={openResource === 'coin'}
              aria-controls={coinPopoverId}
              onClick={() => toggleResource('coin')}
            >
              <PixelIcon name="coin" size={24} />
              <span className="font-dungeon text-[.875rem] text-dark leading-none">{displayCoins}</span>
            </button>

            {openResource === 'ai' && (
              <div id={aiPopoverId} className="px-pop px-header-popover text-left">
                <div className="px-4 py-2 border-b border-line">
                  <p className="text-xs font-black text-dark">AI 잔여량 (오늘)</p>
                  <p className="mt-1 text-xs font-bold text-sub">
                    {usage
                      ? <><span className={usage.remaining === 0 ? 'text-danger' : 'text-dark'}>{usage.remaining}</span> / {usage.limit}점</>
                      : loading ? '확인 중이에요.' : '현재 확인할 수 없어요.'}
                  </p>
                </div>
                <div className="px-4 py-2 border-b border-line">
                  <p className="text-xs font-semibold text-sub leading-relaxed">
                    Dumpit!은 베타 서비스 중이에요. 모든 활동이 무료인 대신
                    AI 기능에는 일일 사용량 제한이 있어요.
                  </p>
                </div>
                {AI_COST_ROWS.map(([label, cost, isTotal], idx) => (
                  <div
                    key={label}
                    className={`flex items-center justify-between px-4 py-2 ${idx > 0 ? 'px-dots' : ''} ${isTotal ? 'bg-chip' : ''}`} /* spacing-ok: 팝오버 안의 줄이지 목록 행이 아니며 48로 하면 7줄 팝오버가 늘어진다 */
                  >
                    <span className={`text-xs ${isTotal ? 'font-black text-dark' : 'font-semibold text-sub'}`}>{label}</span>
                    <span className="text-xs font-black text-dark">{cost}</span>
                  </div>
                ))}
                <div className="px-4 py-2 border-t border-line">
                  <p className="text-xs font-semibold text-sub">매일 자정(KST)에 초기화돼요.</p>
                </div>
              </div>
            )}

            {openResource === 'coin' && (
              <div id={coinPopoverId} className="px-pop px-header-popover p-4 text-left text-xs font-bold text-sub">
                상점에서 각종 테마와 꾸미기 용품, 스티커로 교환할 수 있어요.
              </div>
            )}
          </div>

          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => {
                setOpenResource(null)
                setMenuOpen((current) => !current)
              }}
              aria-controls={menuOpen ? accountMenuId : undefined}
              aria-expanded={menuOpen}
              aria-label="계정 메뉴"
              aria-describedby={urgentCount > 0 ? urgentId : undefined}
              ref={accountButtonRef}
              className="px-header-account-button px-hit font-bold text-sm text-dark"
            >
              <span className="px-header-avatar">
                {user?.picture
                  ? <img src={user.picture} alt="" className="w-full h-full object-cover" />
                  : (user?.name?.[0] ?? '?')}
              </span>
              {urgentCount > 0 && <span aria-hidden="true" className="px-header-badge" />}
            </button>
            {urgentCount > 0 && <span id={urgentId} className="sr-only">마감 임박 {urgentCount}개</span>}

            {menuOpen && (
              <div id={accountMenuId} className="px-header-account-menu">
                <div className="px-pop py-1" ref={accountPanelRef}>
                  <DeadlineNudgeMenu nudges={nudges} onSelect={closeMenuToButton} />
                  <div aria-hidden="true" className="px-dots" />
                  <p className="px-4 pt-2 pb-1 text-xs font-bold text-sub truncate">{user?.email}</p>
                  <Link
                    to="/mypage"
                    onClick={closeMenuToButton}
                    className="flex min-h-[44px] w-full items-center px-4 text-left font-galmuri text-sm text-dark hover:bg-chip"
                  >
                    마이페이지
                  </Link>
                  <button
                    type="button"
                    onClick={() => { closeMenuToButton(); logout() }}
                    className="flex min-h-[44px] w-full items-center px-4 text-left font-galmuri text-sm text-dark hover:bg-chip"
                  >
                    로그아웃
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
