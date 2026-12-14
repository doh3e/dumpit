// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { useCallback, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import useDraftGuard, { DRAFT_GUARD_BODY, DRAFT_GUARD_TITLE } from './useDraftGuard'
import { readFormDraft, writeFormDraft } from '../services/formDraft'
import ConfirmDialog from '../components/common/ConfirmDialog'
import { DraftRestoredStrip } from '../components/common/PixelControls'

beforeEach(() => {
  sessionStorage.clear()
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Harness({ accountKey = 'u@test.com', formKey = 'task:new', onClose = vi.fn() }) {
  const [title, setTitle] = useState('')
  const handleRestore = useCallback((d) => {
    if (typeof d.title === 'string') setTitle(d.title)
  }, [])
  const handleDiscard = useCallback(() => setTitle(''), [])

  const guard = useDraftGuard({
    accountKey,
    formKey,
    values: { title },
    dirty: Boolean(title.trim()),
    onRestore: handleRestore,
    onDiscard: handleDiscard,
    onClose,
  })

  return (
    <div>
      {guard.restored && <DraftRestoredStrip onDiscard={guard.discardDraft} />}
      <input aria-label="제목" value={title} onChange={(e) => setTitle(e.target.value)} />
      <button type="button" onClick={guard.requestClose}>창 닫기</button>
      <button type="button" onClick={() => { guard.clearSavedDraft(); onClose() }}>저장 완료</button>
      {guard.confirmingClose && <ConfirmDialog {...guard.guardDialogProps} />}
    </div>
  )
}

describe('useDraftGuard', () => {
  it('빈 창은 경고 없이 바로 닫힌다', () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: '창 닫기' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('입력 중 자동 임시저장하고, 닫을 때 확인창을 띄우며 닫아도 초안을 유지한다', () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '초안 내용' } })
    expect(readFormDraft('u@test.com', 'task:new')).toEqual({ title: '초안 내용' })

    fireEvent.click(screen.getByRole('button', { name: '창 닫기' }))
    const dialog = screen.getByRole('dialog', { name: DRAFT_GUARD_TITLE })
    expect(dialog).toHaveTextContent(DRAFT_GUARD_BODY)
    const keepBtn = screen.getByRole('button', { name: '계속 쓰기' })
    expect(keepBtn).toHaveClass('px-btn')
    expect(keepBtn).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(keepBtn)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '창 닫기' }))
    fireEvent.click(screen.getByRole('button', { name: '닫기' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(readFormDraft('u@test.com', 'task:new')).toEqual({ title: '초안 내용' })
  })

  it('다시 열면 임시저장 내용을 복원하고 안내 띠와 지우기 동작을 제공한다', () => {
    writeFormDraft('u@test.com', 'task:new', { title: '복원된 글' })
    render(<Harness />)

    expect(screen.getByLabelText('제목')).toHaveValue('복원된 글')
    expect(screen.getByRole('status')).toHaveTextContent('임시저장한 내용을 불러왔어요.')

    fireEvent.click(screen.getByRole('button', { name: '지우기' }))
    expect(screen.getByLabelText('제목')).toHaveValue('')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(readFormDraft('u@test.com', 'task:new')).toBeNull()
  })

  it('저장 성공 시 clearSavedDraft가 임시저장을 지운다', () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '저장할 글' } })
    expect(readFormDraft('u@test.com', 'task:new')).toEqual({ title: '저장할 글' })

    fireEvent.click(screen.getByRole('button', { name: '저장 완료' }))
    expect(readFormDraft('u@test.com', 'task:new')).toBeNull()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('dirty 상태일 때만 beforeunload 리스너가 preventDefault를 호출한다', () => {
    render(<Harness />)
    const cleanEv = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(cleanEv)
    expect(cleanEv.defaultPrevented).toBe(false)

    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '작성 중' } })
    const dirtyEv = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirtyEv)
    expect(dirtyEv.defaultPrevented).toBe(true)
  })
})
