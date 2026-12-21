/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import IdeaDumpPage from './IdeaDumpPage'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  dispatchAiUsed: vi.fn(),
  showToast: vi.fn(),
  aiUsage: null,
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    default: {
      get: mocks.get,
      post: mocks.post,
      patch: mocks.patch,
      put: mocks.put,
      delete: mocks.delete,
    },
  }
})

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { email: 'tester@example.com' } }),
}))

vi.mock('../hooks/useToast', () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}))

vi.mock('../hooks/useAiUsage', () => ({
  default: () => mocks.aiUsage,
  dispatchAiUsed: mocks.dispatchAiUsed,
}))

const firstIdea = {
  ideaId: 1,
  title: '첫 번째 아이디어',
  content: '첫 번째 본문',
  category: 'OTHER',
  pinned: false,
  parentIdeaId: null,
  convertedTaskId: null,
  stickerCode: null,
  updatedAt: '2026-09-11T09:00:00+09:00',
}

const secondIdea = {
  ...firstIdea,
  ideaId: 2,
  title: '두 번째 아이디어',
  content: '두 번째 본문',
  updatedAt: '2026-09-11T10:00:00+09:00',
}

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: '/ideas', element: <IdeaDumpPage /> },
      { path: '/brain-dump', element: <p>브레인덤프 화면</p> },
      { path: '/shop', element: <p>상점 화면</p> },
    ],
    { initialEntries: ['/ideas'] },
  )
  return render(<RouterProvider router={router} />)
}

function deferred() {
  let resolve
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

describe('IdeaDumpPage', () => {
  let ideas

  beforeEach(() => {
    sessionStorage.clear()
    // 스티커 목록 모듈 캐시를 비워 테스트마다 /shop/catalog 응답을 새로 쓴다
    window.dispatchEvent(new Event('dumpit:catalog-updated'))
    ideas = [firstIdea, secondIdea]
    mocks.get.mockReset().mockImplementation((url) => {
      if (url === '/ideas') return Promise.resolve({ data: ideas })
      if (url === '/shop/catalog') return Promise.resolve({ data: { items: [] } })
      return Promise.reject(new Error(`예상하지 못한 GET ${url}`))
    })
    mocks.post.mockReset()
    mocks.patch.mockReset()
    mocks.put.mockReset()
    mocks.delete.mockReset()
    mocks.dispatchAiUsed.mockReset()
    mocks.showToast.mockReset()
    mocks.aiUsage = {
      usage: { used: 25, remaining: 75, limit: 100, resetAt: '2026-09-12T00:00:00+09:00' },
      loading: false,
      refresh: vi.fn(),
      hasEnough: vi.fn((cost) => cost <= 75),
    }
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('숨은 h1·머리줄·왼쪽 점선 목록·오른쪽 읽기 상자(.px-frame)로 구성하고 검색과 선택을 유지한다', async () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: '아이디어' })).toHaveClass('sr-only')
    const detailSection = await screen.findByRole('region', { name: '아이디어 상세' })
    expect(detailSection).toHaveClass('px-frame', 'bg-card')
    expect(within(detailSection).getByRole('heading', { level: 3, name: '첫 번째 아이디어' })).toBeInTheDocument()

    const listSection = screen.getByRole('region', { name: '아이디어 목록' })
    const searchInput = within(listSection).getByRole('searchbox', { name: '검색' })
    expect(searchInput).toHaveClass('px-field', 'px-field-on-bg')
    expect(listSection.textContent).not.toMatch(/[▼▶]/)

    fireEvent.change(searchInput, { target: { value: '두 번째' } })
    expect(within(listSection).queryByRole('button', { name: /첫 번째 아이디어/ })).not.toBeInTheDocument()
    fireEvent.click(within(listSection).getByRole('button', { name: /두 번째 아이디어/ }))
    expect(within(detailSection).getByRole('heading', { level: 3, name: '두 번째 아이디어' })).toBeInTheDocument()
  })

  it('브레인덤프 글자 링크가 /brain-dump로 이동한다', async () => {
    renderPage()
    await screen.findByRole('region', { name: '아이디어 상세' })

    const link = screen.getByRole('link', { name: /브레인덤프/ })
    expect(link).toHaveAttribute('href', '/brain-dump')
    fireEvent.click(link)
    expect(await screen.findByText('브레인덤프 화면')).toBeInTheDocument()
  })

  it('+ 새 아이디어 ㉮ 창에서 Enter로 저장하고 닫기 경고·임시저장을 지원한다', async () => {
    mocks.post.mockImplementation(async (url, body) => {
      if (url !== '/ideas') throw new Error(`예상하지 못한 POST ${url}`)
      const created = { ...firstIdea, ideaId: 3, title: body.title, content: body.content, category: body.category }
      ideas = [...ideas, created]
      return { data: created }
    })
    renderPage()
    await screen.findByRole('region', { name: '아이디어 상세' })

    fireEvent.click(screen.getByRole('button', { name: '+ 새 아이디어' }))
    const dialog = screen.getByRole('dialog', { name: '새 아이디어' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(within(dialog).queryByRole('button', { name: '루틴', exact: true })).not.toBeInTheDocument()

    const titleInput = within(dialog).getByRole('textbox', { name: '제목' })
    fireEvent.change(titleInput, { target: { value: '세 번째 아이디어' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '업무', exact: true }))

    // 닫기 시 ㉮ 경고 → 닫기 → 다시 열면 복원
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    const guardDlg = screen.getByRole('dialog', { name: '저장하지 않은 내용' })
    fireEvent.click(within(guardDlg).getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('dialog', { name: '새 아이디어' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+ 새 아이디어' }))
    const reopened = screen.getByRole('dialog', { name: '새 아이디어' })
    expect(within(reopened).getByText('임시저장한 내용을 불러왔어요.')).toBeInTheDocument()
    fireEvent.keyDown(within(reopened).getByRole('textbox', { name: '제목' }), { key: 'Enter' })

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/ideas', expect.objectContaining({
      title: '세 번째 아이디어',
      category: 'WORK',
    })))
    const detailSection = screen.getByRole('region', { name: '아이디어 상세' })
    await waitFor(() => expect(within(detailSection).getByRole('heading', { level: 3, name: '세 번째 아이디어' })).toBeInTheDocument())
  })

  it('+ 하위 아이디어는 상위와 카테고리가 채워진 새 아이디어 ㉮ 창을 연다', async () => {
    ideas = [{ ...firstIdea, category: 'STUDY' }, secondIdea]
    renderPage()
    const detailSection = await screen.findByRole('region', { name: '아이디어 상세' })

    fireEvent.click(within(detailSection).getByRole('button', { name: '+ 하위 아이디어' }))
    const dialog = screen.getByRole('dialog', { name: '새 아이디어' })
    expect(within(dialog).getByLabelText('상위 아이디어')).toHaveValue('1')
    expect(within(dialog).getByRole('button', { name: '학업', exact: true })).toHaveAttribute('aria-pressed', 'true')
  })

  it('새 아이디어의 상위를 바꾸면 기본값이 따라가고 직접 고른 카테고리는 보존한다', async () => {
    ideas = [{ ...firstIdea, category: 'WORK' }, { ...secondIdea, category: 'STUDY' }]
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '+ 새 아이디어' }))
    const dialog = within(screen.getByRole('dialog', { name: '새 아이디어' }))
    const parent = dialog.getByLabelText('상위 아이디어')
    const choose = value => fireEvent.change(parent, { target: { value } })
    choose('1')
    expect(dialog.getByRole('button', { name: '업무' })).toHaveAttribute('aria-pressed', 'true')
    choose('')
    expect(dialog.getByRole('button', { name: '기타' })).toHaveAttribute('aria-pressed', 'true')
    choose('2')
    expect(dialog.getByRole('button', { name: '학업' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(dialog.getByRole('button', { name: '건강' }))
    choose('1')
    expect(dialog.getByRole('button', { name: '건강' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('전환 버튼은 보조 버튼이고 비용 표시는 장식이며 전환 중에는 한 번만 요청한다', async () => {
    const pending = deferred()
    mocks.post.mockReturnValue(pending.promise)
    renderPage()
    const button = await screen.findByRole('button', { name: '태스크로 전환, AI 1점 사용' })
    expect(button).toHaveClass('px-btn-sec')
    const cost = within(button).getByText('1')
    expect(cost).toHaveAttribute('aria-hidden', 'true')
    expect(cost).toHaveTextContent(/^1$/)
    expect(cost).toHaveClass('text-xs', 'gap-1')
    expect(cost.querySelector('svg')).toHaveAttribute('viewBox', '0 0 16 16')
    expect(cost.querySelector('svg')).toHaveAttribute('width', '16')
    fireEvent.click(button)
    expect(screen.getByRole('button', { name: '전환 중' })).toBeDisabled()
    fireEvent.click(button)
    expect(mocks.post).toHaveBeenCalledTimes(1)
    pending.resolve({})
    await waitFor(() => expect(button).toBeEnabled())
  })

  it('전환에 실패해도 아이디어를 유지하고 다시 시도할 수 있다', async () => {
    mocks.post.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: { taskId: 99 } })
    renderPage()
    const button = await screen.findByRole('button', { name: '태스크로 전환, AI 1점 사용' })
    fireEvent.click(button)
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith(expect.any(String), 'error'))
    expect(button).toBeEnabled()
    expect(button).toHaveAttribute('aria-busy', 'false')
    fireEvent.click(button)
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('태스크로 전환했어요.', 'success'))
    expect(mocks.post).toHaveBeenCalledTimes(2)
  })

  it('상세 하단 한 줄에서 태스크 전환(1점)과 삭제 확인창을 처리하며 window.confirm을 쓰지 않는다', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    mocks.post.mockResolvedValue({ data: { taskId: 99 } })
    mocks.delete.mockImplementation(async () => {
      ideas = [secondIdea]
      return { data: {} }
    })

    renderPage()
    const detailSection = await screen.findByRole('region', { name: '아이디어 상세' })

    const convertBtn = within(detailSection).getByRole('button', { name: '태스크로 전환, AI 1점 사용' })
    fireEvent.click(convertBtn)
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/ideas/1/convert-to-task'))
    expect(mocks.showToast).toHaveBeenCalledWith('태스크로 전환했어요.', 'success')

    // 삭제 → ConfirmDialog
    fireEvent.click(within(detailSection).getByRole('button', { name: '삭제' }))
    const delDialog = screen.getByRole('dialog', { name: '아이디어 삭제' })
    fireEvent.click(within(delDialog).getByRole('button', { name: '삭제' }))

    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/ideas/1'))
    expect(confirmSpy).not.toHaveBeenCalled()
    await waitFor(() => expect(within(detailSection).getByRole('heading', { level: 3, name: '두 번째 아이디어' })).toBeInTheDocument())
  })

  it('하위 아이디어가 있으면 삭제를 비활성화하고 이유 한 줄을 보여준다', async () => {
    ideas = [firstIdea, { ...secondIdea, title: '연결된 하위 아이디어', parentIdeaId: firstIdea.ideaId }]
    renderPage()
    const detailSection = await screen.findByRole('region', { name: '아이디어 상세' })

    const del = within(detailSection).getByRole('button', { name: '삭제' })
    expect(del).toHaveClass('px-btn-sec', 'px-btn-sec-danger')
    expect(del).toBeDisabled()
    expect(del).toHaveAccessibleDescription('하위 아이디어가 있으면 삭제할 수 없어요.')
    expect(within(detailSection).getByText('하위 아이디어가 있으면 삭제할 수 없어요.')).toBeInTheDocument()
  })

  it('스티커를 고르면 트레이가 닫히고 슬롯에 스티커 이름이 보인다', async () => {
    mocks.get.mockImplementation((url) => {
      if (url === '/ideas') return Promise.resolve({ data: ideas })
      if (url === '/shop/catalog') {
        return Promise.resolve({ data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } })
      }
      return Promise.reject(new Error(`예상하지 못한 GET ${url}`))
    })
    mocks.put.mockResolvedValue({ data: { stickerCode: 'sticker.star' } })
    renderPage()
    const detailSection = await screen.findByRole('region', { name: '아이디어 상세' })
    expect(within(detailSection).queryByRole('button', { name: '스티커' })).not.toBeInTheDocument()

    const slot = within(detailSection).getByRole('button', { name: '스티커 붙이기' })
    const heading = within(detailSection).getByRole('heading', { level: 3, name: '첫 번째 아이디어' })
    expect(slot.parentElement).toContainElement(heading)
    fireEvent.click(slot)
    expect(slot).toHaveAttribute('aria-expanded', 'true')
    const tray = within(detailSection).getByRole('group', { name: '스티커' })
    expect(slot).toHaveAttribute('aria-controls', tray.id)
    expect(slot.compareDocumentPosition(tray) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(await within(tray).findByRole('button', { name: '스티커 별' }))
    expect(mocks.put).toHaveBeenCalledWith('/ideas/1/sticker', { code: 'sticker.star' })
    expect(within(detailSection).queryByRole('group', { name: '스티커' })).not.toBeInTheDocument()
    expect(slot).toHaveFocus()
    const filled = await within(detailSection).findByRole('button', { name: '부착된 스티커: 별' })
    expect(filled).toHaveAttribute('aria-expanded', 'false')
  })

  it('스티커 저장 중에는 슬롯을 다시 열 수 없어 PUT이 한 번만 간다', async () => {
    mocks.get.mockImplementation((url) => {
      if (url === '/ideas') return Promise.resolve({ data: ideas })
      if (url === '/shop/catalog') {
        return Promise.resolve({ data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } })
      }
      return Promise.reject(new Error(`예상하지 못한 GET ${url}`))
    })
    const pending = deferred()
    mocks.put.mockReturnValue(pending.promise)
    renderPage()
    const detailSection = await screen.findByRole('region', { name: '아이디어 상세' })

    const slot = within(detailSection).getByRole('button', { name: '스티커 붙이기' })
    expect(slot).not.toHaveAttribute('aria-disabled')
    fireEvent.click(slot)
    fireEvent.click(await within(detailSection).findByRole('button', { name: '스티커 별' }))
    expect(slot).toHaveAttribute('aria-disabled', 'true')
    expect(slot).toHaveFocus()

    fireEvent.click(slot)
    expect(within(detailSection).queryByRole('group', { name: '스티커' })).not.toBeInTheDocument()
    expect(mocks.put).toHaveBeenCalledTimes(1)

    await act(async () => pending.resolve({ data: { stickerCode: 'sticker.star' } }))
    expect(within(detailSection).getByRole('button', { name: '부착된 스티커: 별' })).not.toHaveAttribute('aria-disabled')
  })

  it('다른 아이디어를 고르면 열린 트레이가 닫힌다', async () => {
    renderPage()
    const detailSection = await screen.findByRole('region', { name: '아이디어 상세' })
    fireEvent.click(within(detailSection).getByRole('button', { name: '스티커 붙이기' }))
    expect(within(detailSection).getByRole('group', { name: '스티커' })).toBeInTheDocument()

    const listSection = screen.getByRole('region', { name: '아이디어 목록' })
    fireEvent.click(within(listSection).getByRole('button', { name: /두 번째 아이디어/ }))
    expect(within(detailSection).getByRole('heading', { level: 3, name: '두 번째 아이디어' })).toBeInTheDocument()
    expect(within(detailSection).queryByRole('group', { name: '스티커' })).not.toBeInTheDocument()
    expect(within(detailSection).getByRole('button', { name: '스티커 붙이기' })).toHaveAttribute('aria-expanded', 'false')

    // 되돌아가도 닫힌 채다
    fireEvent.click(within(listSection).getByRole('button', { name: /첫 번째 아이디어/ }))
    expect(within(detailSection).queryByRole('group', { name: '스티커' })).not.toBeInTheDocument()
  })

  it('깊이 0 행은 하위 유무와 상관없이 같은 띠 클래스, 깊이 1 행에는 bg-card가 없다', async () => {
    ideas = [
      firstIdea,
      { ...secondIdea, title: '하위 아이디어', parentIdeaId: firstIdea.ideaId },
      { ...secondIdea, ideaId: 3, title: '하위 없는 최상위' },
    ]
    renderPage()
    const list = await screen.findByRole('region', { name: '아이디어 목록' })
    const rowOf = (re) => within(list).getByRole('button', { name: re }).parentElement
    expect(rowOf(/하위 없는 최상위/)).toHaveClass('bg-card')
    fireEvent.click(within(list).getByRole('button', { name: /하위 없는 최상위/ }))
    expect(rowOf(/첫 번째 아이디어/)).toHaveClass('bg-card')
    fireEvent.click(within(list).getAllByRole('button', { name: '하위 아이디어 펼치기' }).find((b) => !b.disabled))
    expect(rowOf(/^하위 1단계/)).not.toHaveClass('bg-card')
    fireEvent.click(within(list).getByRole('button', { name: /첫 번째 아이디어/ }))
    fireEvent.click(within(list).getByRole('button', { name: /하위 없는 최상위/ }))
    expect(rowOf(/하위 없는 최상위/)).not.toHaveClass('bg-card')
  })

  it('로딩·실패·빈 상태를 차분한 문구로 표시하고 다시 시도로 복구한다', async () => {
    const req = deferred()
    mocks.get.mockReset().mockReturnValueOnce(req.promise)
    renderPage()
    expect(screen.getByText('불러오는 중...')).toBeInTheDocument()

    await act(async () => req.resolve({ data: [] }))
    expect(await screen.findByText('아이디어가 아직 없어요.')).toBeInTheDocument()
    expect(screen.getByText('브레인덤프에서 정리한 아이디어도 여기에 모여요.')).toBeInTheDocument()

    cleanup()
    mocks.get.mockReset().mockRejectedValueOnce(new Error('fail')).mockResolvedValueOnce({ data: [firstIdea] })
    renderPage()
    expect(await screen.findByText('아이디어를 불러오지 못했어요.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByRole('region', { name: '아이디어 상세' })).toBeInTheDocument()
  })
})
