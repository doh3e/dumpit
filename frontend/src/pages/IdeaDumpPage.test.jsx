/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import IdeaDumpPage from './IdeaDumpPage'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  dispatchAiUsed: vi.fn(),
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

describe('IdeaDumpPage', () => {
  let ideas
  let confirmSpy

  beforeEach(() => {
    ideas = [firstIdea, secondIdea]
    mocks.get.mockReset().mockImplementation((url) => {
      if (url === '/ideas') return Promise.resolve({ data: ideas })
      return Promise.reject(new Error(`예상하지 못한 GET ${url}`))
    })
    mocks.post.mockReset()
    mocks.patch.mockReset()
    mocks.put.mockReset()
    mocks.delete.mockReset()
    mocks.dispatchAiUsed.mockReset()
    mocks.aiUsage = {
      usage: {
        used: 25,
        remaining: 75,
        limit: 100,
        resetAt: '2026-09-12T00:00:00+09:00',
      },
      loading: false,
      refresh: vi.fn(),
      hasEnough: vi.fn((cost) => cost <= 75),
    }
    localStorage.clear()
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('첫 항목을 선택하고 검색한 다른 항목을 재조회 뒤에도 유지한다', async () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: '아이디어' })).toHaveClass('page-refined-heading')
    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('첫 번째 아이디어'))
    expect(screen.getByText('저장한 아이디어').parentElement).toHaveClass('surface-refined', 'px-5', 'py-3')

    const detailSection = screen.getByRole('heading', { name: '아이디어 상세' }).closest('section')
    expect(detailSection).toHaveClass('surface-refined', 'p-5')
    expect(detailSection).not.toHaveClass('card-retro')
    const pinnedCheckbox = screen.getByRole('checkbox', { name: '고정' })
    expect(pinnedCheckbox).toHaveClass('h-4', 'w-4')
    expect(pinnedCheckbox.closest('label')).toHaveClass('min-h-[max(44px,2.75rem)]', 'px-2')

    const firstRow = screen.getByRole('button', { name: /첫 번째 아이디어/ }).parentElement
    expect(firstRow).toHaveClass('surface-refined', 'border', 'border-edge', 'bg-chip')
    expect(firstRow).not.toHaveClass('btn-refined-selected', 'border-2', 'shadow-retro')

    const searchInput = screen.getByRole('textbox', { name: '검색' })
    fireEvent.change(searchInput, { target: { value: '두 번째' } })
    expect(within(searchInput.closest('section')).queryByRole('button', { name: /첫 번째 아이디어/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /두 번째 아이디어/ }))
    expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('두 번째 아이디어')

    ideas = [{ ...firstIdea, title: '첫 번째 아이디어 갱신' }, { ...secondIdea, title: '두 번째 아이디어 갱신' }]
    mocks.patch.mockResolvedValueOnce({ data: secondIdea })
    fireEvent.click(within(detailSection).getByRole('button', { name: '저장', exact: true }))

    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('두 번째 아이디어 갱신'))
  })

  it('새 아이디어 카테고리 선택지에 루틴이 없다', async () => {
    renderPage()
    await screen.findByRole('textbox', { name: '아이디어 제목' })
    const titleInput = screen.getByRole('textbox', { name: '제목', exact: true })
    const form = within(titleInput.closest('.space-y-3'))
    expect(form.getByRole('button', { name: '기타', exact: true })).toBeInTheDocument()
    expect(form.queryByRole('button', { name: '루틴', exact: true })).not.toBeInTheDocument()
  })

  it('덤프 토글 없이 새 아이디어 칸이 바로 열려 있고 Enter로 저장해 생성 항목을 선택한다', async () => {
    mocks.post.mockImplementation(async (url) => {
      if (url !== '/ideas') throw new Error(`예상하지 못한 POST ${url}`)
      const created = { ...firstIdea, ideaId: 3, title: '세 번째 아이디어', content: '' }
      ideas = [...ideas, created]
      return { data: created }
    })
    renderPage()
    await screen.findByRole('textbox', { name: '아이디어 제목' })

    expect(screen.queryByRole('button', { name: '덤프', exact: true })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '새 아이디어', exact: true })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: '아이디어 입력' })).not.toBeInTheDocument()

    const titleInput = screen.getByRole('textbox', { name: '제목', exact: true })
    expect(titleInput).toHaveClass('input-refined')
    const newIdeaForm = within(titleInput.closest('.space-y-3'))
    const otherCategory = newIdeaForm.getByRole('button', { name: '기타', exact: true })
    const workCategory = newIdeaForm.getByRole('button', { name: '업무', exact: true })
    expect(otherCategory).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(workCategory)
    expect(otherCategory).toHaveAttribute('aria-pressed', 'false')
    expect(workCategory).toHaveAttribute('aria-pressed', 'true')

    fireEvent.change(titleInput, { target: { value: '세 번째 아이디어' } })
    fireEvent.keyDown(titleInput, { key: 'Enter' })

    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('세 번째 아이디어'))
    expect(mocks.post).toHaveBeenCalledWith('/ideas', expect.objectContaining({ title: '세 번째 아이디어', category: 'WORK' }))
    expect(titleInput).toHaveValue('')
  })

  it('"브레인덤프에서 쏟아내기" 링크가 /brain-dump로 가고 옛 AI 추출 API를 부르지 않는다', async () => {
    renderPage()
    await screen.findByRole('textbox', { name: '아이디어 제목' })

    expect(screen.getByText('여러 생각을 한꺼번에 적으려면')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: '브레인덤프에서 쏟아내기' })
    expect(link).toHaveAttribute('href', '/brain-dump')
    expect(mocks.post).not.toHaveBeenCalled()

    fireEvent.click(link)
    expect(await screen.findByText('브레인덤프 화면')).toBeInTheDocument()
  })

  it('예전 덤프 입력칸이 남긴 로컬 저장 글은 지우지 않는다', async () => {
    localStorage.setItem('dumpit:idea-scratch', '예전에 쓰던 글')
    renderPage()
    await screen.findByRole('textbox', { name: '아이디어 제목' })
    expect(localStorage.getItem('dumpit:idea-scratch')).toBe('예전에 쓰던 글')
  })

  it('쏟아내기 길 머리줄은 점선 구분선과 12 화살표', async () => {
    renderPage()
    await screen.findByRole('textbox', { name: '아이디어 제목' })
    const link = screen.getByRole('link', { name: '브레인덤프에서 쏟아내기' })
    const chevron = link.querySelectorAll('svg')[1]
    expect(chevron).toHaveAttribute('viewBox', '0 0 12 12')
    expect(chevron).toHaveAttribute('width', '12')
    const head = screen.getByRole('heading', { name: '새 아이디어' }).parentElement
    expect(head).toHaveClass('border-dotted', 'border-[color:var(--px-dot)]')
    expect(head.outerHTML).not.toMatch(/text-\[\d+px\]/)
  })

  it('선택한 아이디어를 삭제하면 남은 첫 아이디어를 선택한다', async () => {
    mocks.delete.mockImplementation(async () => {
      ideas = [firstIdea]
      return { data: {} }
    })
    renderPage()
    await screen.findByRole('textbox', { name: '아이디어 제목' })
    fireEvent.click(screen.getByRole('button', { name: /두 번째 아이디어/ }))
    expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('두 번째 아이디어')

    fireEvent.click(screen.getByRole('button', { name: '삭제' }))

    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('첫 번째 아이디어'))
    expect(confirmSpy).toHaveBeenCalledWith('이 아이디어를 삭제할까요?')
  })

  it('창 focus가 오면 다시 받아 목록에 반영한다', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('첫 번째 아이디어'))
    ideas = [firstIdea, { ...secondIdea, title: '다른 기기에서 바꾼 제목' }]
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(await screen.findByRole('button', { name: /다른 기기에서 바꾼 제목/ })).toBeInTheDocument()
  })

  it('수정 중인 폼이 있으면 자동 갱신을 건너뛰어 입력을 지킨다', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('첫 번째 아이디어'))
    const title = screen.getByRole('textbox', { name: '아이디어 제목' })
    fireEvent.change(title, { target: { value: '고치는 중' } })
    const calls = () => mocks.get.mock.calls.filter(([url]) => url === '/ideas').length
    const before = calls()
    ideas = [{ ...firstIdea, title: '서버에서 바뀜' }, secondIdea]
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(calls()).toBe(before)
    expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('고치는 중')
  })

  it('삭제 요청 뒤에 도착한 옛 자동 갱신 응답은 지운 아이디어를 되살리지 않는다', async () => {
    mocks.delete.mockImplementation(async () => {
      ideas = [secondIdea]
      return { data: {} }
    })
    renderPage()
    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('첫 번째 아이디어'))
    const auto = deferred()
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementationOnce(() => auto.promise).mockImplementation(base)
    await act(async () => { window.dispatchEvent(new Event('focus')) })

    fireEvent.click(screen.getByRole('button', { name: '삭제' }))
    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('두 번째 아이디어'))

    await act(async () => { auto.resolve({ data: [firstIdea, secondIdea] }) })
    expect(screen.queryByRole('button', { name: /첫 번째 아이디어/ })).not.toBeInTheDocument()
  })

  it('조회 중과 빈 목록을 그림자 없는 refined 표면으로 표시한다', async () => {
    const request = deferred()
    mocks.get.mockReset().mockReturnValueOnce(request.promise)
    renderPage()

    const loadingSurface = screen.getByText('불러오는 중...').parentElement
    expect(loadingSurface).toHaveClass('surface-refined', 'px-5', 'py-12')
    expect(loadingSurface).not.toHaveClass('card-retro')

    await act(async () => request.resolve({ data: [] }))

    const emptySurface = await screen.findByText('아이디어가 아직 없어요')
    expect(emptySurface.parentElement).toHaveClass('surface-refined', 'px-5', 'py-12')
    expect(emptySurface.parentElement).not.toHaveClass('card-retro')
  })

  it('하위 아이디어 영역과 선택 버튼을 refined 표면과 44px 조작 영역으로 표시한다', async () => {
    ideas = [firstIdea, { ...secondIdea, title: '연결된 하위 아이디어', parentIdeaId: firstIdea.ideaId }]
    renderPage()
    await waitFor(() => expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('첫 번째 아이디어'))

    const childHeading = screen.getByRole('heading', { name: '하위 아이디어' })
    expect(childHeading.closest('.surface-refined')).toHaveClass('border', 'p-3')
    const childButton = screen.getByRole('button', { name: /연결된 하위 아이디어/ })
    expect(childButton).toHaveClass('btn-refined', '!block', 'w-full', 'text-left')
    expect(childButton).not.toHaveClass('border-2')
  })
})
