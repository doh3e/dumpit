/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import AddTaskModal from './AddTaskModal'
import EditTaskModal from './EditTaskModal'
import StickerPicker from './StickerPicker'
import SubtaskProposalModal from './SubtaskProposalModal'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  dispatchAiUsed: vi.fn(),
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, default: mocks }
})

vi.mock('../hooks/useAiUsage', () => ({
  default: () => ({
    usage: { used: 10, remaining: 90, limit: 100 },
    loading: false,
    hasEnough: () => true,
  }),
  dispatchAiUsed: mocks.dispatchAiUsed,
}))

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

beforeEach(() => {
  mocks.get.mockReset()
  mocks.post.mockReset().mockResolvedValue({ data: {} })
  mocks.patch.mockReset().mockResolvedValue({ data: {} })
  mocks.delete.mockReset().mockResolvedValue({ data: {} })
  mocks.dispatchAiUsed.mockReset()
  // StickerPicker의 모듈 캐시를 비워 테스트마다 /shop/catalog를 새로 부르게 한다
  window.dispatchEvent(new Event('dumpit:catalog-updated'))
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('할 일 모달', () => {
  it('루틴 태스크는 카테고리 버튼 대신 읽기 전용 칩과 안내를 보이고 PATCH에 category를 보내지 않는다', async () => {
    const task = {
      taskId: 4, title: '아침 운동', description: '', deadline: '2026-12-31T18:00:00', startTime: null,
      estimatedMinutes: null, category: 'HEALTH', routineId: 7, aiPriorityScore: 0.5, userPriorityScore: null, isLocked: false,
    }
    render(<EditTaskModal task={task} onClose={vi.fn()} onUpdated={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '업무' })).not.toBeInTheDocument()
    expect(screen.getByText('건강')).toBeInTheDocument()
    expect(screen.getByText('루틴 태스크의 카테고리는 루틴에서 바꿀 수 있어요.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalled())
    expect(mocks.patch.mock.calls[0][1]).not.toHaveProperty('category')
  })

  it('일반 태스크는 PATCH에 category를 그대로 보낸다', async () => {
    const task = {
      taskId: 5, title: '일반', description: '', deadline: '2026-12-31T18:00:00', startTime: null,
      estimatedMinutes: null, category: 'WORK', aiPriorityScore: 0.5, userPriorityScore: null, isLocked: false,
    }
    render(<EditTaskModal task={task} onClose={vi.fn()} onUpdated={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalled())
    expect(mocks.patch.mock.calls[0][1]).toHaveProperty('category', 'WORK')
  })

  it('onStickerChange가 있으면 메모 아래 스티커 줄에서 고른 스티커를 { taskId, stickerCode }로만 넘긴다', async () => {
    mocks.get.mockResolvedValue({ data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } })
    const task = {
      taskId: 6, title: '스티커 붙일 일', description: '', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'WORK', aiPriorityScore: 0.5, userPriorityScore: null, isLocked: false,
      stickerCode: null,
    }
    const onStickerChange = vi.fn()
    render(
      <MemoryRouter>
        <EditTaskModal task={task} onClose={vi.fn()} onUpdated={vi.fn()} onStickerChange={onStickerChange} />
      </MemoryRouter>,
    )

    const label = screen.getByText('스티커')
    const memo = screen.getByRole('textbox', { name: '메모 (선택)' })
    expect(memo.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '스티커 붙이기' }))
    const star = await screen.findByRole('button', { name: '별' })
    // 모달 <dialog> 밖(body)으로 띄우면 inert라 눌리지 않는다 — 대화상자 안에 떠야 한다
    expect(screen.getByRole('dialog', { name: '일정 수정' })).toContainElement(star)
    fireEvent.click(star)
    expect(onStickerChange).toHaveBeenCalledWith({ taskId: 6, stickerCode: 'sticker.star' })
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('수정 모달 안 스티커 팝오버: 트리거 바로 뒤에 열리고 첫 스티커로 포커스, Esc는 팝오버만 닫고 트리거로 돌아간다', async () => {
    mocks.get.mockResolvedValue({ data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } })
    const task = {
      taskId: 10, title: '키보드로 붙일 일', description: '', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'WORK', aiPriorityScore: 0.5, userPriorityScore: null, isLocked: false,
      stickerCode: null,
    }
    const onClose = vi.fn()
    render(
      <MemoryRouter>
        <EditTaskModal task={task} onClose={onClose} onUpdated={vi.fn()} onStickerChange={vi.fn()} />
      </MemoryRouter>,
    )

    const trigger = screen.getByRole('button', { name: '스티커 붙이기' })
    fireEvent.click(trigger)
    const star = await screen.findByRole('button', { name: '별' })
    expect(trigger.compareDocumentPosition(star) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(star.compareDocumentPosition(screen.getByRole('button', { name: '저장' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await waitFor(() => expect(star).toHaveFocus())

    // preventDefault가 네이티브 <dialog>의 Esc 닫기(cancel)를 막는다
    expect(fireEvent.keyDown(star, { key: 'Escape' })).toBe(false)
    expect(screen.queryByRole('button', { name: '별' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: '일정 수정' })).toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.click(await screen.findByRole('button', { name: '별' }))
    expect(trigger).toHaveFocus()
  })

  it('onStickerChange가 없으면 스티커 줄을 숨긴다', () => {
    const task = {
      taskId: 7, title: '일', description: '', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'WORK', aiPriorityScore: 0.5, userPriorityScore: null, isLocked: false,
    }
    render(<EditTaskModal task={task} onClose={vi.fn()} onUpdated={vi.fn()} />)
    expect(screen.queryByText('스티커')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '스티커 붙이기' })).not.toBeInTheDocument()
  })

  it('스티커 줄은 열린 동안에도 props의 지금 stickerCode를 보인다', async () => {
    mocks.get.mockResolvedValue({ data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } })
    const task = {
      taskId: 8, title: '스티커 바뀌는 일', description: '', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'WORK', aiPriorityScore: 0.5, userPriorityScore: null, isLocked: false,
      stickerCode: null,
    }
    const props = { onClose: vi.fn(), onUpdated: vi.fn(), onStickerChange: vi.fn() }
    const view = render(<MemoryRouter><EditTaskModal task={task} {...props} /></MemoryRouter>)
    expect(screen.getByRole('button', { name: '스티커 붙이기' })).toBeInTheDocument()

    view.rerender(<MemoryRouter><EditTaskModal task={{ ...task, stickerCode: 'sticker.star' }} {...props} /></MemoryRouter>)
    const trigger = screen.getByRole('button', { name: '부착된 스티커: 별' })
    fireEvent.click(trigger)
    expect(await screen.findByRole('button', { name: '별' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '떼기' })).toBeInTheDocument()
  })

  it('추가 모달이 refined 표면·입력·선택 상태를 사용하고 기존 payload를 보존한다', async () => {
    const onClose = vi.fn()
    render(<AddTaskModal onClose={onClose} onCreated={vi.fn()} />)

    const dialog = screen.getByRole('dialog', { name: '일정 추가' })
    expect(dialog.firstElementChild).toHaveClass('surface-refined', 'p-5')
    expect(screen.getByRole('textbox', { name: '할 일 *' })).toHaveClass('input-refined')
    expect(screen.getByRole('textbox', { name: '메모 (선택)' })).toHaveClass('input-refined')

    const aiMode = screen.getByRole('button', { name: 'AI가 알아서' })
    const todayMode = screen.getByRole('button', { name: '오늘까지' })
    expect(aiMode).toHaveClass('btn-refined', 'btn-refined-selected')
    expect(aiMode).toHaveAttribute('aria-pressed', 'true')
    expect(todayMode).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(todayMode)
    expect(todayMode).toHaveAttribute('aria-pressed', 'true')

    expect(screen.getByRole('checkbox', { name: '시작 시간 입력' }).closest('label')).toHaveClass('min-h-[max(44px,2.75rem)]')
    fireEvent.change(screen.getByRole('textbox', { name: '할 일 *' }), { target: { value: '자료 정리' } })
    fireEvent.click(screen.getByRole('button', { name: '추가하기' }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/tasks', expect.objectContaining({
      title: '자료 정리',
      noDeadline: false,
      startTime: null,
      estimatedMinutes: null,
    })))
    expect(mocks.post.mock.calls[0][1].deadline).toMatch(/T23:59$/)

    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('수정 모달의 날짜·시간 필드 이름과 저장·삭제 조작 위계를 유지한다', () => {
    const task = {
      taskId: 3,
      title: '수정할 일',
      description: '',
      deadline: '2026-12-31T18:00:00',
      startTime: '2026-12-31T17:00:00',
      estimatedMinutes: 60,
      category: 'WORK',
      aiPriorityScore: 0.5,
      userPriorityScore: null,
      isLocked: true,
    }
    render(<EditTaskModal task={task} onClose={vi.fn()} onUpdated={vi.fn()} />)

    const dialog = screen.getByRole('dialog', { name: '일정 수정' })
    expect(dialog.firstElementChild).toHaveClass('surface-refined', 'p-5')
    expect(screen.getByLabelText('마감 시간')).toHaveClass('input-refined')
    expect(screen.getByLabelText('시작 시간 (선택)')).toHaveClass('input-refined')
    expect(screen.getByLabelText('예상 시간 (선택)')).toHaveClass('input-refined')
    expect(screen.getByRole('button', { name: '삭제' })).toHaveClass('btn-refined', 'btn-refined-danger')
    expect(screen.getByRole('button', { name: '저장' })).toHaveClass('btn-refined', 'btn-refined-primary')
  })

  it('서브태스크 제안의 체크 본체는 작게 유지하고 라벨로 44px 조작 영역을 제공한다', async () => {
    mocks.post.mockResolvedValueOnce({
      data: { subtasks: [{ title: '자료 찾기', description: '', estimatedMinutes: 20 }] },
    })
    render(<SubtaskProposalModal task={{ taskId: 3, title: '수정할 일' }} onClose={vi.fn()} onCreated={vi.fn()} />)

    const include = await screen.findByRole('checkbox', { name: '하위 태스크 포함' })
    expect(include).toHaveClass('h-4', 'w-4')
    expect(include.closest('label')).toHaveClass('min-h-[max(44px,2.75rem)]', 'min-w-[max(44px,2.75rem)]')
    expect(screen.getByRole('dialog', { name: '태스크 쪼개기' }).firstElementChild).toHaveClass('surface-refined', 'p-5')
    expect(screen.getByRole('textbox', { name: '서브태스크 제목' })).toHaveClass('input-refined')
    expect(screen.getByRole('button', { name: '선택한 항목 저장' })).toHaveClass('btn-refined', 'btn-refined-primary')
  })
})

describe('StickerPicker', () => {
  it('스프라이트 크기는 유지하고 트리거·선택지 조작 영역만 확대한다', async () => {
    mocks.get.mockResolvedValue({
      data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] },
    })
    render(
      <MemoryRouter>
        <StickerPicker current={null} onSelect={vi.fn()} />
      </MemoryRouter>,
    )

    const trigger = screen.getByRole('button', { name: '스티커 붙이기' })
    expect(trigger).toHaveClass('btn-refined')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')

    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/shop/catalog'))
    const sticker = await screen.findByRole('button', { name: '별' })
    expect(sticker).toHaveClass('btn-refined')
    expect(sticker).toHaveAttribute('aria-pressed', 'false')
    expect(within(sticker).getByRole('img')).toHaveClass('h-6', 'w-6')
    expect(sticker.parentElement).toHaveClass('gap-1.5')
  })

  it('보유한 스티커가 없으면 권유형 없이 상점 링크를 보이고 그 링크로 포커스한다', async () => {
    mocks.get.mockResolvedValue({ data: { items: [] } })
    render(
      <MemoryRouter>
        <StickerPicker current={null} onSelect={vi.fn()} />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: '스티커 붙이기' }))
    const link = await screen.findByRole('link', { name: '상점에서 스티커를 살 수 있어요' })
    await waitFor(() => expect(link).toHaveFocus())
    expect(document.body).not.toHaveTextContent(/해보세요/)
  })

  it('대화상자 밖에서는 팝오버를 body에 띄운다', async () => {
    mocks.get.mockResolvedValue({ data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } })
    const { container } = render(
      <MemoryRouter>
        <StickerPicker current={null} onSelect={vi.fn()} />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: '스티커 붙이기' }))
    const sticker = await screen.findByRole('button', { name: '별' })
    expect(container).not.toContainElement(sticker)
    expect(document.body).toContainElement(sticker)
  })
})
