import { useEffect, useRef } from 'react'

export default function UndoToast({ message, onUndo, onClose, duration = 4000 }) {
  const timerRef = useRef(null)
  // 부모가 매번 새 콜백을 넘겨도 닫힘 타이머를 다시 세지 않도록 최신 콜백은 ref로 읽는다.
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  useEffect(() => {
    timerRef.current = setTimeout(() => onCloseRef.current?.(), duration)
    return () => clearTimeout(timerRef.current)
  }, [message, duration])

  function handleUndo() {
    clearTimeout(timerRef.current)
    onUndo?.()
    onCloseRef.current?.()
  }

  return (
    <div role="status" className="undo-toast font-galmuri">
      <span className="min-w-0 truncate">{message}</span>
      <button type="button" className="px-hit" onClick={handleUndo}>되돌리기</button>
    </div>
  )
}
