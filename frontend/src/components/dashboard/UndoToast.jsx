import { useCallback, useEffect, useRef } from 'react'

// 포커스나 마우스가 알림 위에 있는 동안은 닫히지 않는다(WCAG 2.2.1) — 둘 다 떠나면 duration을 처음부터 다시 센다.
// live=false면 role=status를 달지 않는다. 내용을 품은 채 붙는 live region은 NVDA+Chrome이 읽지 않을 수 있어서,
// 부모가 늘 떠 있는 알림 영역(utils/announce)으로 한 번 읽히게 할 때 쓴다.
export default function UndoToast({ message, onUndo, onClose, duration = 4000, live = true }) {
  const timerRef = useRef(null)
  const holdRef = useRef({ focus: false, hover: false })
  // 부모가 매번 새 콜백을 넘겨도 닫힘 타이머를 다시 세지 않도록 최신 콜백은 ref로 읽는다.
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  const startTimer = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => onCloseRef.current?.(), duration)
  }, [duration])

  useEffect(() => {
    if (!holdRef.current.focus && !holdRef.current.hover) startTimer()
    return () => clearTimeout(timerRef.current)
  }, [message, startTimer])

  function setHold(next) {
    holdRef.current = { ...holdRef.current, ...next }
    if (holdRef.current.focus || holdRef.current.hover) clearTimeout(timerRef.current)
    else startTimer()
  }

  function handleBlur(event) {
    if (event.currentTarget.contains(event.relatedTarget)) return
    setHold({ focus: false })
  }

  function handleUndo() {
    clearTimeout(timerRef.current)
    onUndo?.()
    onCloseRef.current?.()
  }

  const toastProps = {
    className: 'undo-toast font-galmuri',
    onFocus: () => setHold({ focus: true }),
    onBlur: handleBlur,
    onMouseEnter: () => setHold({ hover: true }),
    onMouseLeave: () => setHold({ hover: false }),
  }
  const content = (
    <>
      <span className="min-w-0 truncate">{message}</span>
      <button type="button" className="px-hit" onClick={handleUndo}>되돌리기</button>
    </>
  )
  return live
    ? <div role="status" {...toastProps}>{content}</div>
    : <div role="presentation" {...toastProps}>{content}</div>
}
