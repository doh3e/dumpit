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
  it('전환 출처를 기존 할 일 제목과 메모 바깥에 표시한다', async () => {
    mocks.get.mockResolvedValue({ data: { parentTitle: '개선안 모음' } })
    render(<EditTaskModal task={{ taskId: 8, title: '달력', description: '토요일' }} onClose={vi.fn()} onUpdated={vi.fn()} />)
    expect(await screen.findByText('상위 아이디어 · 개선안 모음')).toBeVisible()
    expect(screen.getByDisplayValue('달력')).toBeInTheDocument()
    expect(screen.getByDisplayValue('토요일')).toBeInTheDocument()
  })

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
    expect(screen.getByRole('dialog', { name: '태스크 수정' })).toContainElement(star)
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
    expect(screen.getByRole('dialog', { name: '태스크 수정' })).toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.click(await screen.findByRole('button', { name: '별' }))
    expect(trigger).toHaveFocus()
  })

  it('AI 점수로 초기화는 이름표 줄 글자 링크이고, 겹친 44 영역이 아래 중요도 막대 클릭을 가져가지 않게 막대가 relative다', () => {
    const task = {
      taskId: 7, title: '일', description: '', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'WORK', aiPriorityScore: 0.5, userPriorityScore: 0.8, isLocked: false,
    }
    render(<EditTaskModal task={task} onClose={vi.fn()} onUpdated={vi.fn()} />)
    const reset = screen.getByRole('button', { name: 'AI 점수로 초기화' })
    expect(reset).toHaveClass('px-tbtn', 'px-tbtn-inline')
    expect(screen.getByRole('slider').parentElement).toHaveClass('relative')
    fireEvent.click(reset)
    expect(screen.queryByRole('button', { name: 'AI 점수로 초기화' })).not.toBeInTheDocument()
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

  it('추가 모달이 도트 창틀·입력·선택 상태를 사용하고 기존 payload를 보존한다', async () => {
    const onClose = vi.fn()
    render(<AddTaskModal onClose={onClose} onCreated={vi.fn()} />)

    const dialog = screen.getByRole('dialog', { name: '태스크 추가' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(screen.getByRole('textbox', { name: '할 일' })).toHaveClass('px-field')
    const memo = screen.getByRole('textbox', { name: '메모 (선택)' })
    expect(memo).toHaveClass('px-field')
    expect(memo.getAttribute('placeholder')).not.toContain('똑똑하게')

    const aiMode = screen.getByRole('button', { name: 'AI가 알아서' })
    const todayMode = screen.getByRole('button', { name: '오늘까지' })
    expect(aiMode).toHaveClass('px-tab')
    expect(aiMode).toHaveAttribute('aria-pressed', 'true')
    expect(todayMode).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(todayMode)
    expect(todayMode).toHaveAttribute('aria-pressed', 'true')

    expect(screen.getByRole('checkbox', { name: '시작 시간 입력' })).toHaveClass('px-check', 'px-hit')
    expect(screen.queryByRole('button', { name: '취소' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: '할 일' }), { target: { value: '자료 정리' } })
    fireEvent.click(screen.getByRole('button', { name: '추가하기' }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/tasks', expect.objectContaining({
      title: '자료 정리',
      noDeadline: false,
      startTime: null,
      estimatedMinutes: null,
    })))
    expect(mocks.post.mock.calls[0][1].deadline).toMatch(/T23:59$/)
  })

  it('추가 모달에서 내용이 있을 때 닫으려 하면 닫기 경고 확인창이 뜨고, [계속 쓰기]가 채움·초기 초점이다', () => {
    const onClose = vi.fn()
    render(<AddTaskModal onClose={onClose} onCreated={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: '할 일' }), { target: { value: '임시 할 일' } })
    fireEvent.click(screen.getByRole('button', { name: '닫기' }))

    const guard = screen.getByRole('dialog', { name: '저장하지 않은 내용' })
    expect(guard).toBeInTheDocument()
    const keepBtn = within(guard).getByRole('button', { name: '계속 쓰기' })
    const closeBtn = within(guard).getByRole('button', { name: '닫기' })
    expect(keepBtn).toHaveClass('px-btn')
    expect(closeBtn).toHaveClass('px-btn-sec')
    expect(keepBtn).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(closeBtn)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('수정 모달의 날짜·시각 분리 칸, 20칸 중요도 막대, 삭제 확인창 위계를 유지한다', async () => {
    const onUpdated = vi.fn()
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
    render(<EditTaskModal task={task} onClose={vi.fn()} onUpdated={onUpdated} />)

    const dialog = screen.getByRole('dialog', { name: '태스크 수정' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(screen.getByLabelText('마감 날짜')).toHaveClass('px-field')
    expect(screen.getByLabelText('마감 시각')).toHaveClass('px-field')
    expect(screen.getByLabelText('시작 날짜')).toHaveClass('px-field')
    expect(screen.getByLabelText('시작 시각')).toHaveClass('px-field')
    expect(screen.getByLabelText('예상 시간')).toHaveClass('px-field')
    expect(screen.getByRole('slider', { name: '중요도' })).toHaveAttribute('aria-valuenow', '50')

    const deleteTrigger = screen.getByRole('button', { name: '삭제' })
    expect(deleteTrigger).toHaveClass('px-btn-sec', 'px-btn-sec-danger')
    expect(deleteTrigger).not.toHaveClass('px-tbtn')
    expect(screen.getByRole('button', { name: '저장' })).toHaveClass('px-btn')

    fireEvent.click(deleteTrigger)
    const confirmDlg = screen.getByRole('dialog', { name: '할 일 삭제' })
    const dangerBtn = within(confirmDlg).getByRole('button', { name: '삭제' })
    expect(dangerBtn).toHaveClass('px-btn-danger')
    fireEvent.click(dangerBtn)
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/tasks/3'))
    expect(onUpdated).toHaveBeenCalledTimes(1)
  })

  it('서브태스크 제안은 도트 창틀·픽셀 체크·도트 입력을 사용한다', async () => {
    mocks.post.mockResolvedValueOnce({
      data: { subtasks: [{ title: '자료 찾기', description: '', estimatedMinutes: 20 }] },
    })
    render(<SubtaskProposalModal task={{ taskId: 3, title: '수정할 일' }} onClose={vi.fn()} onCreated={vi.fn()} />)

    const include = await screen.findByRole('checkbox', { name: '하위 태스크 포함' })
    expect(include).toHaveClass('px-check', 'px-hit')
    expect(screen.getByRole('dialog', { name: '태스크 쪼개기' }).firstElementChild).toHaveClass('px-dlg')
    expect(screen.getByRole('textbox', { name: '서브태스크 제목' })).toHaveClass('px-field')
    expect(screen.getByRole('button', { name: '선택한 항목 저장' })).toHaveClass('px-btn')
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
    expect(trigger).toHaveClass('px-cat-btn', 'px-hit')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')

    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/shop/catalog'))
    const sticker = await screen.findByRole('button', { name: '별' })
    expect(sticker).toHaveClass('px-cell')
    expect(sticker).toHaveAttribute('aria-pressed', 'false')
    expect(within(sticker).getByRole('img')).toHaveClass('h-8', 'w-8')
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

  it('업적으로 획득한 전용 스티커도 ownedStickers 목록에서 표시한다', async () => {
    mocks.get.mockResolvedValue({
      data: {
        items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }],
        ownedStickers: ['sticker.star', 'sticker.ach.sprout', 'sticker.ach.medal'],
      },
    })
    render(
      <MemoryRouter>
        <StickerPicker current={null} onSelect={vi.fn()} />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: '스티커 붙이기' }))
    expect(await screen.findByRole('button', { name: '별' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '새싹 배지' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '백 개 메달' })).toBeInTheDocument()
  })
})
