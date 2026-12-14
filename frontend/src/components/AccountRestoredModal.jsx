import { useEffect, useRef, useState } from 'react'
import Dialog from './Dialog'

/**
 * 탈퇴 유예 기간에 다시 로그인하면 백엔드가 계정을 자동 복구하고
 * /dashboard?restored=1 로 보낸다. 그 사실을 한 번만 알린다.
 */
export default function AccountRestoredModal() {
  const [open, setOpen] = useState(false)
  const okBtnRef = useRef(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('restored') !== '1') return

    setOpen(true)
    // 새로고침하거나 뒤로 갔다 와도 다시 뜨지 않도록 주소에서 지운다
    params.delete('restored')
    const query = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (query ? `?${query}` : ''))
  }, [])

  if (!open) return null

  return (
    <Dialog
      onClose={() => setOpen(false)}
      title="계정을 복구했어요"
      variant="pixel"
      showClose={false}
      initialFocusRef={okBtnRef}
      className="w-full max-w-md"
    >
      <p className="text-[0.9375rem] leading-relaxed text-dark">
        탈퇴 신청을 취소했어요. 할 일과 아이디어, 루틴까지 예전 기록을 그대로 돌려놓았어요.
      </p>
      <div className="px-dlg-foot">
        <span className="flex-1" />
        <button
          ref={okBtnRef}
          type="button"
          onClick={() => setOpen(false)}
          className="px-btn"
        >
          확인
        </button>
      </div>
    </Dialog>
  )
}
