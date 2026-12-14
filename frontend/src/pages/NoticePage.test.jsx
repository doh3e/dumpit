/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import NoticePage from './NoticePage'
import NoticeModal from '../components/NoticeModal'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('../services/api', () => ({
  default: { get: mocks.get },
}))

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

const longTitle = '작은 화면에서도 생략되지 않고 여러 줄로 끝까지 읽을 수 있어야 하는 아주 긴 한국어 서비스 업데이트와 운영 안내 제목'
const pinnedNotice = {
  noticeId: 1,
  title: longTitle,
  content: '## 점검 내용\n- **중요**한 변경을 확인해주세요.',
  pinned: true,
  publishAt: '2026-09-10T09:00:00+09:00',
  createdAt: '2026-09-10T08:00:00+09:00',
  updatedAt: '2026-09-10T10:00:00+09:00',
}

const firstPageNotice = {
  noticeId: 2,
  title: '일반 공지 첫 페이지',
  content: '첫 번째 페이지 내용입니다.',
  pinned: false,
  publishAt: '2026-09-09T09:00:00+09:00',
  createdAt: '2026-09-09T09:00:00+09:00',
  updatedAt: '2026-09-09T09:00:00+09:00',
}

const secondPageNotice = {
  noticeId: 3,
  title: '두 번째 페이지 공지',
  content: '두 번째 페이지 내용입니다.',
  pinned: false,
  publishAt: '2026-09-08T09:00:00+09:00',
  createdAt: '2026-09-08T09:00:00+09:00',
  updatedAt: '2026-09-08T09:00:00+09:00',
}

describe('NoticePage', () => {
  beforeEach(() => {
    mocks.get.mockReset().mockImplementation((_url, { params }) => Promise.resolve({
      data: {
        pinned: [pinnedNotice],
        notices: params.page === 0 ? [firstPageNotice] : [secondPageNotice],
        totalPages: 2,
      },
    }))
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('숨은 h1·점선 목록·유일한 .px-frame 읽기 상자를 사용하고 선택 공지의 마크다운과 수정일을 표시한다', async () => {
    const { container } = render(<NoticePage />)

    const h1 = await screen.findByRole('heading', { level: 1, name: '공지사항' })
    expect(h1).toHaveClass('sr-only')
    expect(container.querySelector('.surface-refined')).toBeNull()
    expect(container.querySelector('.label-retro')).toBeNull()
    expect(container.querySelectorAll('.px-frame')).toHaveLength(1)

    const list = screen.getByRole('region', { name: '공지 목록' })
    const pinnedRow = within(list).getByRole('button', { name: new RegExp(longTitle) })
    expect(pinnedRow).toHaveAttribute('aria-current', 'true')
    expect(pinnedRow).toHaveClass('bg-primary-soft', 'text-on-primary-soft')
    expect(within(pinnedRow).getByText('고정')).toHaveClass('px-tag')

    const reader = screen.getByRole('article', { name: '공지 읽기' })
    expect(reader).toHaveClass('px-frame')
    expect(within(reader).getByText('26.09.10 등록')).toBeInTheDocument()
    expect(within(reader).getByText('26.09.10 수정')).toBeInTheDocument()
    expect(within(reader).getByRole('heading', { level: 2, name: '점검 내용' })).toBeInTheDocument()

    const normalRow = within(list).getByRole('button', { name: /일반 공지 첫 페이지/ })
    fireEvent.click(normalRow)
    expect(normalRow).toHaveAttribute('aria-current', 'true')
    expect(within(reader).getByText('첫 번째 페이지 내용입니다.')).toBeInTheDocument()
  })

  it('페이지 이동 시 새 페이지 공지를 불러오고 현재 페이지를 표시한다', async () => {
    render(<NoticePage />)
    await screen.findByText('일반 공지 첫 페이지')

    fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }))

    const reader = await screen.findByRole('article', { name: '공지 읽기' })
    expect(await within(reader).findByRole('heading', { level: 3, name: '두 번째 페이지 공지' })).toBeInTheDocument()
    await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/notices', { params: { page: 1 } }))
    const page2Btn = screen.getByRole('button', { name: '2' })
    expect(page2Btn).toHaveAttribute('aria-current', 'page')
    expect(page2Btn).toHaveClass('bg-primary-soft', 'text-on-primary-soft')
  })

  it('불러오기 실패 시 오류 문구와 다시 시도 버튼을 제공하고 재시도하면 복구한다', async () => {
    mocks.get
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ data: { pinned: [pinnedNotice], notices: [firstPageNotice], totalPages: 1 } })

    render(<NoticePage />)

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('공지를 불러오지 못했어요.')).toBeInTheDocument()

    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByText('일반 공지 첫 페이지')).toBeInTheDocument()
  })

  it('공지가 없으면 빈 상태 안내를 표시한다', async () => {
    mocks.get.mockResolvedValueOnce({ data: { pinned: [], notices: [], totalPages: 0 } })
    render(<NoticePage />)

    expect(await screen.findByText('아직 공지가 없어요.')).toBeInTheDocument()
    expect(screen.getByText('업데이트와 운영 안내를 모아볼 수 있어요.')).toBeInTheDocument()
  })
})

describe('NoticeModal', () => {
  afterEach(cleanup)

  it('㉮ pixel 창에 ×·영문 Notice 라벨 없이 지난 공지 링크와 확인 버튼만 둔다', () => {
    const onClose = vi.fn()
    render(
      <MemoryRouter>
        <NoticeModal notice={pinnedNotice} onClose={onClose} />
      </MemoryRouter>,
    )

    const dialog = screen.getByRole('dialog', { name: '공지사항' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(within(dialog).queryByText('Notice')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: '지난 공지' })).toHaveAttribute('href', '/notices')

    fireEvent.click(within(dialog).getByRole('button', { name: '확인' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
