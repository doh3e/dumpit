import { Component, Suspense, lazy, useSyncExternalStore } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { API_BASE_URL } from '../services/api'
import LandingStars from '../components/landing/LandingStars'
import PixelIcon from '../components/common/PixelIcon'
import PixelLogo from '../components/common/PixelLogo'
import WithdrawalPendingModal from '../components/WithdrawalPendingModal'
import useDocumentTitle, { titleFor } from '../hooks/useDocumentTitle'

const LandingSandbox = lazy(() => import('../components/landing/LandingSandbox'))

// 체험판 조각을 못 불러오거나 체험판이 던져도 앱 에러 바운더리까지 올라가면 로그인 버튼까지 랜딩 전체가 사라진다 — 체험판만 비운다
class SandboxBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? null : this.props.children }
}

const FEATURES = [
  { icon: 'home', title: '대시보드', desc: '오늘 할 일과 궤도를 한눈에' },
  { icon: 'dump', title: '브레인덤프', desc: '줄글로 쏟아내면 할 일로 정리' },
  { icon: 'idea', title: '아이디어', desc: '떠오른 생각을 모으고 다듬기' },
  { icon: 'routine', title: '루틴', desc: '반복하는 일을 알아서 챙기기' },
  { icon: 'user', title: '마이페이지', desc: '내 하루가 어떻게 쌓였는지' },
]

// 행성 로고는 정수배(×3 = 336px)로만 그린다. 336px이 들어가지 않는 좁은 폭에서는 ×2로 내린다.
const WIDE_QUERY = '(min-width: 400px)'
function subscribeWide(onChange) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(WIDE_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
const isWide = () => typeof window.matchMedia !== 'function' || window.matchMedia(WIDE_QUERY).matches

export default function HomePage() {
  useDocumentTitle(titleFor(useLocation().pathname))
  const [searchParams] = useSearchParams()
  const loginError = searchParams.get('error')
  // 탈퇴 유예 중 계정은 실패가 아니라 "복구하시겠습니까?" 확인 대상 — 모달이 따로 처리한다
  const showLoginError = loginError && loginError !== 'withdrawal_pending'
  const logoScale = useSyncExternalStore(subscribeWide, isWide, () => true) ? 3 : 2

  const handleGoogleLogin = () => {
    window.location.href = `${API_BASE_URL}/oauth2/authorization/google`
  }

  return (
    <div className="landing flex flex-col">
      <LandingStars />
      <WithdrawalPendingModal />
      <main className="land-inner flex-1 w-full">
        <section className="land-hero">
          <span data-land-solid className="flex"><PixelLogo variant="planet" scale={logoScale} /></span>
          {showLoginError && (
            <p role="alert" data-land-solid className="land-err">로그인에 실패했어요. 다시 시도해주세요.</p>
          )}
          <h1 data-land-solid className="font-galmuri">생각을 쏟아내면, AI가 정리해드려요</h1>
          <p data-land-solid className="land-sub">해야 할 일들이 우주먼지처럼 뒤엉켜 있나요?</p>
          <p data-land-solid className="land-big font-dungeon"><span>그냥 다 쏟아내세요!</span></p>
          <button type="button" data-land-solid onClick={handleGoogleLogin} className="land-gbtn font-galmuri">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            Google로 시작하기
          </button>
          <p data-land-solid className="land-terms">
            로그인하면{' '}
            <Link to="/terms">서비스 이용약관</Link>과{' '}
            <Link to="/privacy">개인정보처리방침</Link>에 동의하는 것으로 봐요.
          </p>
        </section>

        <ul data-land-solid className="land-feats" aria-label="기능">
          {FEATURES.map(({ icon, title, desc }) => (
            <li key={title} className="land-ft">
              <span className="land-ico"><PixelIcon name={icon} tone="mono" /></span>
              <h2 className="font-galmuri">{title}</h2>
              <p>{desc}</p>
            </li>
          ))}
        </ul>

        <section aria-label="체험판" id="sandbox" data-land-solid className="land-sbx">
          <h2 className="font-galmuri">로그인 전에 미리 체험해보세요</h2>
          <p className="land-note">미리보기이므로 가상의 데이터를 사용합니다.</p>
          <SandboxBoundary>
            {/* 자리 높이 = 불러온 ① 쏟아내기 화면 높이(기본 글자 크기, 390~1280px 폭 실측) — ①을 바꾸면 다시 잰다 */}
            <Suspense fallback={<div aria-hidden="true" className="min-h-[461px]" />}>
              <LandingSandbox />
            </Suspense>
          </SandboxBoundary>
        </section>
      </main>

      <footer className="land-inner w-full">
        <div data-land-solid className="land-foot">
          <span>&copy; 2026 Dumpit!</span>
          <Link to="/privacy">개인정보처리방침</Link>
          <Link to="/terms">서비스 이용약관</Link>
          <a href="mailto:dumpitadmin@gmail.com">문의하기</a>
        </div>
      </footer>
    </div>
  )
}
