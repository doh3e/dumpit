// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { axe } from 'vitest-axe'
import * as matchers from 'vitest-axe/matchers'
import ConfirmDialog from './ConfirmDialog'

expect.extend(matchers)

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

afterEach(cleanup)

describe('ConfirmDialog', () => {
  it('㉮ 게임 창틀에 닫기 × 버튼 없이 [취소][확인]을 렌더링하고 첫 버튼에 초점을 둔다', async () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    const { baseElement } = render(
      <ConfirmDialog
        title="할 일 삭제"
        body="‘보고서’를 삭제할까요?"
        confirmLabel="삭제"
        danger
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    const dlg = screen.getByRole('dialog', { name: '할 일 삭제' })
    expect(dlg.firstElementChild).toHaveClass('px-dlg')
    expect(dlg.querySelector('.px-dlg-x')).toBeNull()
    expect(screen.getByText('‘보고서’를 삭제할까요?')).toBeInTheDocument()

    const cancelBtn = screen.getByRole('button', { name: '취소' })
    const confirmBtn = screen.getByRole('button', { name: '삭제' })
    expect(cancelBtn).toHaveClass('px-btn-sec')
    expect(confirmBtn).toHaveClass('px-btn-danger')
    expect(cancelBtn).toHaveFocus()

    fireEvent.click(confirmBtn)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    fireEvent.click(cancelBtn)
    expect(onCancel).toHaveBeenCalledTimes(1)

    expect(await axe(baseElement)).toHaveNoViolations()
  })

  it('primaryFirst=true면 첫 버튼이 채움(초기 초점), 둘째 버튼이 테두리다', () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        title="저장하지 않은 내용"
        body="닫아도 임시저장돼요."
        cancelLabel="계속 쓰기"
        confirmLabel="닫기"
        primaryFirst
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    const keepBtn = screen.getByRole('button', { name: '계속 쓰기' })
    const closeBtn = screen.getByRole('button', { name: '닫기' })
    expect(keepBtn).toHaveClass('px-btn')
    expect(closeBtn).toHaveClass('px-btn-sec')
    expect(keepBtn).toHaveFocus()

    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
