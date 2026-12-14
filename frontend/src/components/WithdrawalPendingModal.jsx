import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL } from '../services/api'
import Dialog from './Dialog'

/**
 * 탈퇴 유예 중인 계정으로 로그인하면 백엔드가 복구 대신 /?error=withdrawal_pending 으로
 * 돌려보낸다. 여기서 복구 의사를 물어, 동의할 때만 ?restore=1 로 다시 로그인해 복구한다.
 * 거절하면 주소에서 지워 로그아웃 상태 그대로 남는다.
 */
export default function WithdrawalPendingModal() {
  const [open, setOpen] = useState(false)
  const cancelBtnRef = useRef(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setOpen(params.get('error') === 'withdrawal_pending')
  }, [])

  const dismiss = () => {
    setOpen(false)
    const params = new URLSearchParams(window.location.search)
    params.delete('error')
    const query = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (query ? `?${query}` : ''))
  }

  if (!open) return null

  return (
    <Dialog
      onClose={dismiss}
      title="탈퇴 처리가 진행 중인 계정이에요."
      variant="pixel"
      showClose={false}
      initialFocusRef={cancelBtnRef}
      className="w-full max-w-md"
    >
      <p className="text-[0.9375rem] leading-relaxed text-dark">
        복구할까요?
        <br />
        복구하면 탈퇴 신청이 취소되고 예전 기록이 모두 그대로 돌아와요.
      </p>
      <div className="px-dlg-foot">
        <button
          ref={cancelBtnRef}
          type="button"
          onClick={dismiss}
          className="px-btn-sec flex-1"
        >
          아니요
        </button>
        <a
          href={`${API_BASE_URL}/oauth2/authorization/google?restore=1`}
          className="px-btn flex-1 text-center"
        >
          복구하기
        </a>
      </div>
    </Dialog>
  )
}
