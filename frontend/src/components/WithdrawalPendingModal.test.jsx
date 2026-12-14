// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import WithdrawalPendingModal from './WithdrawalPendingModal'
import AccountRestoredModal from './AccountRestoredModal'

vi.mock('../services/api', () => ({ API_BASE_URL: 'https://api.test/api' }))

beforeAll(() => {
  // jsdom은 showModal/close를 구현하지 않는다
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
  }
})

function renderAt(url) {
  window.history.replaceState({}, '', url)
  return render(<WithdrawalPendingModal />)
}

describe('WithdrawalPendingModal', () => {
  afterEach(() => {
    cleanup()
    window.history.replaceState({}, '', '/')
  })

  it('error=withdrawal_pending이면 ㉮ pixel 복구 확인 모달을 띄운다', () => {
    renderAt('/?error=withdrawal_pending')

    const dialog = screen.getByRole('dialog', { name: '탈퇴 처리가 진행 중인 계정이에요.' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument()
    expect(screen.getByText('탈퇴 처리가 진행 중인 계정이에요.')).toBeInTheDocument()
    expect(screen.getByText(/복구할까요\?/)).toBeInTheDocument()
    // 복구는 새 OAuth 진입이 곧 동의 — restore=1이 실려야 서버가 복구 의사로 인정한다
    expect(screen.getByRole('link', { name: '복구하기' }).getAttribute('href')).toBe(
      'https://api.test/api/oauth2/authorization/google?restore=1',
    )
    expect(screen.getByRole('button', { name: '아니요' })).toHaveClass('px-btn-sec')
    expect(screen.getByRole('link', { name: '복구하기' })).toHaveClass('px-btn')
  })

  it('다른 로그인 오류에는 뜨지 않는다', () => {
    renderAt('/?error=login_failed')

    expect(screen.queryByText('탈퇴 처리가 진행 중인 계정이에요.')).toBeNull()
  })

  it('아니요를 누르면 닫히고 주소에서 오류 플래그를 지운다', () => {
    renderAt('/?error=withdrawal_pending')

    fireEvent.click(screen.getByRole('button', { name: '아니요' }))

    expect(screen.queryByText('탈퇴 처리가 진행 중인 계정이에요.')).toBeNull()
    expect(window.location.search).toBe('')
  })
})

describe('AccountRestoredModal', () => {
  afterEach(() => {
    cleanup()
    window.history.replaceState({}, '', '/')
  })

  it('restored=1이면 ㉮ pixel 안내 창을 띄우고 확인 버튼으로 닫는다', () => {
    window.history.replaceState({}, '', '/dashboard?restored=1')
    render(<AccountRestoredModal />)

    const dialog = screen.getByRole('dialog', { name: '계정을 복구했어요' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument()
    expect(screen.getByText(/탈퇴 신청을 취소했어요/)).toBeInTheDocument()
    expect(window.location.search).toBe('')

    fireEvent.click(screen.getByRole('button', { name: '확인' }))
    expect(screen.queryByRole('dialog', { name: '계정을 복구했어요' })).not.toBeInTheDocument()
  })
})
