/* @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminPage from './AdminPage'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { userId: 1, email: 'admin@example.test', isAdmin: true } }),
}))

vi.mock('../services/api', () => ({
  default: mocks,
  getApiErrorMessage: (_error, fallback) => fallback,
  isErrorToasted: () => false,
}))

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

const SAMPLE_INQUIRIES = [
  {
    inquiryId: 11,
    subject: '달력 중복 문의',
    message: '일정이 두 번 보여요.',
    userEmail: 'user1@example.test',
    status: 'PENDING',
    createdAt: '2026-12-10T10:00:00',
  },
  {
    inquiryId: 12,
    subject: '답변된 문의',
    message: '확인 부탁해요.',
    userEmail: 'user2@example.test',
    status: 'REPLIED',
    adminReply: '확인했습니다.',
    repliedAt: '2026-12-11T09:00:00',
    createdAt: '2026-12-09T10:00:00',
  },
]

const SAMPLE_USERS = [
  {
    userId: 101,
    nickname: '홍길동',
    email: 'active@example.test',
    status: 'ACTIVE',
    isAdmin: false,
    coinBalance: 120,
    aiUsage: { remaining: 85, limit: 100 },
    activity: { taskCount: 5, routineCount: 2, ideaCount: 3, brainDumpCount: 1 },
    createdAt: '2026-12-01T10:00:00',
  },
  {
    userId: 102,
    nickname: '밴유저',
    email: 'banned@example.test',
    status: 'BANNED',
    banReason: '약관 위반',
    isAdmin: false,
    coinBalance: 0,
    createdAt: '2026-12-02T10:00:00',
  },
  {
    userId: 103,
    nickname: '관리자계정',
    email: 'admin@example.test',
    status: 'ACTIVE',
    isAdmin: true,
    coinBalance: 999,
    createdAt: '2026-11-01T10:00:00',
  },
  {
    userId: 104,
    nickname: '탈퇴회원',
    email: 'withdrawn@example.test',
    status: 'WITHDRAWN',
    isAdmin: false,
    coinBalance: 0,
    createdAt: '2026-11-15T10:00:00',
  },
]

const SAMPLE_NOTICES = [
  {
    noticeId: 7,
    title: '테스트 공지',
    content: '가짜 관리자 데이터입니다.',
    publishAt: '2026-09-11T12:00:00',
    status: 'PUBLISHED',
    pinned: true,
    popup: true,
  },
  {
    noticeId: 8,
    title: '보관된 공지',
    content: '옛 공지입니다.',
    publishAt: '2026-08-01T12:00:00',
    status: 'ARCHIVED',
    pinned: false,
    popup: false,
  },
]

const SAMPLE_STATS = {
  joinedUsers: 3,
  createdTasks: 42,
  createdRoutines: 8,
  brainDumps: 12,
  aiUsageLogs: 19,
  aiUsed: 65,
}

describe('AdminPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    mocks.get.mockImplementation((path) => {
      if (path === '/admin/inquiries') return Promise.resolve({ data: SAMPLE_INQUIRIES })
      if (path === '/admin/users') return Promise.resolve({ data: SAMPLE_USERS })
      if (path === '/admin/notices') return Promise.resolve({ data: SAMPLE_NOTICES })
      if (path === '/admin/stats/today') return Promise.resolve({ data: SAMPLE_STATS })
      return Promise.resolve({ data: [] })
    })
    mocks.post.mockResolvedValue({ data: { ...SAMPLE_USERS[0], coinBalance: 220 } })
    mocks.patch.mockResolvedValue({ data: {} })
    mocks.delete.mockResolvedValue({ data: {} })
  })

  afterEach(() => {
    cleanup()
    sessionStorage.clear()
  })

  it('숨은 h1, 오늘 숫자 6개 점선 줄(AI 사용량 점 단위), 탭 띠와 문의 상세/임시저장을 제공한다', async () => {
    const { container } = render(<AdminPage />)

    expect(screen.getByRole('heading', { level: 1, name: '관리자' })).toHaveClass('sr-only')
    await screen.findByText('달력 중복 문의')
    expect(container.querySelector('.surface-refined')).toBeNull()
    expect(container.querySelector('.btn-refined')).toBeNull()

    // 6-stat row with AI 사용량 65점
    expect(screen.getByText('오늘 가입')).toBeInTheDocument()
    expect(screen.getByText('65')).toBeInTheDocument()

    // 탭 띠 숫자 병합
    const navGroup = screen.getByRole('group', { name: '관리자 메뉴' })
    expect(within(navGroup).getByRole('button', { name: '문의 2 · 대기 1' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(navGroup).getByRole('button', { name: '회원 4' })).toBeInTheDocument()
    expect(within(navGroup).getByRole('button', { name: '공지 2' })).toBeInTheDocument()

    // 대기 중 = 뒤집힌 꼬리표
    const inquiryBtn = screen.getByRole('button', { name: /달력 중복 문의/ })
    expect(within(inquiryBtn).getByText('대기 중')).toHaveClass('px-tag-inv')

    fireEvent.click(inquiryBtn)
    const detail = screen.getByRole('region', { name: '문의 상세' })
    expect(detail).toHaveClass('px-frame')
    expect(within(detail).getByText('일정이 두 번 보여요.')).toBeInTheDocument()

    // 답변 입력 후 닫기 시 닫기 경고
    fireEvent.change(within(detail).getByLabelText('답변 작성'), { target: { value: '확인 후 안내드릴게요.' } })
    fireEvent.click(within(detail).getByRole('button', { name: '상세 닫기' }))
    expect(screen.getByRole('dialog', { name: '저장하지 않은 내용' })).toBeInTheDocument()
  })

  it('회원 탭: 상태 띠·점선 표·밴 뒤집힌 꼬리표·회원 관리 ㉮ 창(코인 인라인 오류·밴 불가 안내·확인창)을 동작시킨다', async () => {
    render(<AdminPage />)
    await screen.findByText('달력 중복 문의')

    fireEvent.click(screen.getByRole('button', { name: '회원 4' }))
    await screen.findByText('홍길동')

    // 밴 표시 = 뒤집힌 꼬리표 (Decision 14)
    const bannedRow = screen.getByText('밴유저').closest('tr')
    const banBadge = bannedRow.querySelector('.px-tag-inv')
    expect(banBadge).toHaveTextContent('밴')
    // 탈퇴 행 흐림 처리
    expect(screen.getByText('탈퇴회원').closest('tr')).toHaveClass('opacity-60')

    // 활성 회원 관리 창 열기
    const activeRow = screen.getByText('홍길동').closest('tr')
    fireEvent.click(within(activeRow).getByRole('button', { name: '관리' }))
    const dialog = screen.getByRole('dialog', { name: '회원 관리' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')

    // 코인 범위 오류 인라인 표시 (alert 금지)
    fireEvent.change(within(dialog).getByLabelText('지급량'), { target: { value: '20000' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '지급' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('지급 코인은 1~10,000 사이 정수로 입력해 주세요.')

    // 정상 코인 지급 → ConfirmDialog
    fireEvent.change(within(dialog).getByLabelText('지급량'), { target: { value: '100' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '지급' }))
    const coinConfirm = screen.getByRole('dialog', { name: '코인 지급' })
    fireEvent.click(within(coinConfirm).getByRole('button', { name: '지급' }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/admin/users/101/coins', { amount: 100, reason: null }))

    // 밴 사유 카운터 + 위험 확인창
    fireEvent.change(within(dialog).getByLabelText('밴 사유'), { target: { value: '도배' } })
    expect(within(dialog).getByText('2 / 500')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: '밴 적용' }))
    const banConfirm = screen.getByRole('dialog', { name: '회원 밴' })
    expect(within(banConfirm).getByRole('button', { name: '밴 적용' })).toHaveClass('px-btn-danger')
    fireEvent.click(within(banConfirm).getByRole('button', { name: '취소' }))

    // 닫기 경고 확인 후 창 닫고 관리자 계정 열기
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    const guardDlg = screen.getByRole('dialog', { name: '저장하지 않은 내용' })
    fireEvent.click(within(guardDlg).getByRole('button', { name: '닫기' }))

    const adminRow = screen.getByText('관리자계정').closest('tr')
    fireEvent.click(within(adminRow).getByRole('button', { name: '관리' }))
    const adminDlg = screen.getByRole('dialog', { name: '회원 관리' })
    expect(within(adminDlg).getByText('관리자 계정은 밴할 수 없어요.')).toBeInTheDocument()
    expect(within(adminDlg).getByRole('button', { name: '밴 적용' })).toBeDisabled()
  })

  it('공지 탭: 한국어 상태·+ 새 공지 2단 900px 모달·푸시 안내·보관 확인창을 제공한다', async () => {
    render(<AdminPage />)
    await screen.findByText('달력 중복 문의')

    fireEvent.click(screen.getByRole('button', { name: '공지 2' }))
    expect(await screen.findByText('테스트 공지')).toBeInTheDocument()
    const publishedArticle = screen.getByText('테스트 공지').closest('article')
    const archivedArticle = screen.getByText('보관된 공지').closest('article')
    expect(publishedArticle).toHaveTextContent(/게시 · 26\.09\.11/)
    expect(archivedArticle).toHaveTextContent(/보관 · 26\.08\.01/)

    // 새 공지 2단 모달 열기 (Decision 13)
    fireEvent.click(screen.getByRole('button', { name: '+ 새 공지' }))
    const modal = screen.getByRole('dialog', { name: '새 공지' })
    expect(modal.firstElementChild).toHaveClass('px-dlg', 'max-w-[900px]')
    expect(within(modal).getByText(/푸시 알림이 발송돼요/)).toBeInTheDocument()
    expect(within(modal).getAllByRole('button', { name: /소제목|굵게|기울임|목록|인용|코드|링크/ })).toHaveLength(7)

    fireEvent.click(within(modal).getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('dialog', { name: '새 공지' })).not.toBeInTheDocument()

    // 공지 보관 확인창 (window.confirm 없음)
    fireEvent.click(within(publishedArticle).getByRole('button', { name: '보관' }))
    const archiveDlg = screen.getByRole('dialog', { name: '공지 보관' })
    fireEvent.click(within(archiveDlg).getByRole('button', { name: '보관' }))
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/admin/notices/7'))
  })

  it('문의 불러오기 실패 시 오류 문구와 다시 시도를 제공한다', async () => {
    mocks.get.mockImplementation((path) => {
      if (path === '/admin/inquiries') return Promise.reject(new Error('fail'))
      return Promise.resolve({ data: [] })
    })

    render(<AdminPage />)
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('문의를 불러오지 못했어요.')).toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
  })
})
