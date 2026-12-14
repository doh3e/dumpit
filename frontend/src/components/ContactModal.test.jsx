// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import ContactModal from './ContactModal'

const mocks = vi.hoisted(() => ({ post: vi.fn() }))

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { userId: 7, email: 'local@example.test' } }),
}))
vi.mock('../services/api', () => ({
  default: { post: mocks.post },
  getApiErrorMessage: (_error, fallback) => fallback,
  isErrorToasted: () => false,
}))

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

describe('ContactModal', () => {
  beforeEach(() => {
    mocks.post.mockReset()
    sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
    sessionStorage.clear()
  })

  it('㉮ pixel 창·㉯ 입력 칸(별표 없음)·단일 × 닫기·3,000자 카운터를 표시한다', () => {
    const onClose = vi.fn()
    render(<ContactModal onClose={onClose} />)

    const dialog = screen.getByRole('dialog', { name: '문의하기' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(screen.queryByRole('button', { name: '취소' })).not.toBeInTheDocument()
    expect(screen.getByText(/local@example\.test/)).toBeInTheDocument()

    const subject = screen.getByLabelText('제목')
    const message = screen.getByLabelText('내용')
    expect(subject).toHaveClass('px-field')
    expect(message).toHaveClass('px-field')
    expect(message).toHaveAttribute('maxlength', '3000')

    fireEvent.change(message, { target: { value: '문의 내용' } })
    expect(screen.getByText('5 / 3,000')).toBeInTheDocument()

    // 내용이 비어 있을 때 닫으면 바로 닫힌다
    fireEvent.change(message, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '닫기' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('내용을 쓰다가 닫으면 닫기 경고가 뜨고 다시 열면 임시저장 복원 띠가 나타난다', () => {
    const onClose = vi.fn()
    const { unmount } = render(<ContactModal onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '달력 오류' } })
    fireEvent.change(screen.getByLabelText('내용'), { target: { value: '일정이 두 번 보여요' } })
    fireEvent.click(screen.getByRole('button', { name: '닫기' }))

    expect(screen.getByRole('dialog', { name: '저장하지 않은 내용' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    // 닫기 확인
    const closeBtns = screen.getAllByRole('button', { name: '닫기' })
    fireEvent.click(closeBtns[closeBtns.length - 1])
    expect(onClose).toHaveBeenCalledOnce()
    unmount()

    // 다시 열면 임시저장 복원 띠 표시
    render(<ContactModal onClose={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('임시저장한 내용을 불러왔어요.')
    expect(screen.getByLabelText('제목')).toHaveValue('달력 오류')
    expect(screen.getByLabelText('내용')).toHaveValue('일정이 두 번 보여요')

    fireEvent.click(screen.getByRole('button', { name: '지우기' }))
    expect(screen.getByLabelText('제목')).toHaveValue('')
  })

  it('전송 성공 시 담백한 완료 화면을 보여 주고 실패 시 인라인 오류를 표시한다', async () => {
    const onClose = vi.fn()
    mocks.post
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce({ data: {} })

    render(<ContactModal onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '문의 제목' } })
    fireEvent.change(screen.getByLabelText('내용'), { target: { value: '문의 본문' } })
    fireEvent.click(screen.getByRole('button', { name: '문의 보내기' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('문의를 보내지 못했어요.')

    fireEvent.click(screen.getByRole('button', { name: '문의 보내기' }))
    expect(await screen.findByText('문의를 보냈어요.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument()
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getByRole('button', { name: '확인' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
