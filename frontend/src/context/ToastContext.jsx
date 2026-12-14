import { useEffect, useRef, useState } from 'react'
import { TOAST_EVENT } from '../services/notifyToast'
import { ToastContext } from './toastState'
import PixelMark from '../components/common/PixelMark'

const SUCCESS_MS = 3200

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null)
  const timerRef = useRef(null)
  const layerRef = useRef(null)

  const showToast = (message, type = 'error') => {
    if (!message) return
    if (timerRef.current) window.clearTimeout(timerRef.current)
    setToast({ id: Date.now(), message, type })
    // 오류는 사용자가 닫을 때까지 유지 — 덤벙대는 사용자가 실패를 놓치지 않게(스펙 5.1)
    if (type === 'success') timerRef.current = window.setTimeout(() => setToast(null), SUCCESS_MS)
  }

  useEffect(() => {
    const handler = (event) => showToast(event.detail?.message, event.detail?.type)
    window.addEventListener(TOAST_EVENT, handler)
    return () => {
      window.removeEventListener(TOAST_EVENT, handler)
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  // 모달 <dialog>는 top layer에 그려져 z-index를 무시한다 — 토스트도 popover로 top layer에 올려야 보인다
  useEffect(() => {
    const el = layerRef.current
    if (!el || typeof el.showPopover !== 'function') return
    try { el.showPopover() } catch {}
    return () => { try { el.hidePopover() } catch {} }
  }, [toast?.id])

  const isError = toast?.type !== 'success'

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div
          ref={layerRef}
          popover="manual"
          className="fixed left-1/2 top-4 z-[100] flex justify-center w-[calc(100%-2rem)] max-w-md -translate-x-1/2 m-0 border-0 p-0 bg-transparent text-inherit overflow-visible right-auto bottom-auto"
        >
          <div
            key={toast.id}
            role={isError ? 'alert' : 'status'}
            className={isError ? 'px-toast-err' : 'px-toast'}
          >
            <p className="flex-1 min-w-0 font-bold">{toast.message}</p>
            {isError && (
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="닫기"
                className="px-toast-x px-hit"
              >
                <PixelMark name="close" size={12} />
              </button>
            )}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}
