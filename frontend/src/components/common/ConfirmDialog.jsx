import { useRef } from 'react'
import Dialog from '../Dialog'

/**
 * ㉮ 게임 창 확인 대화상자 (설계 §4, §5).
 * 닫기 × 버튼 없이 [취소][동작] 두 버튼만 둔다.
 * primaryFirst=true이면 첫 버튼(cancelLabel)을 채움 버튼 + 초기 초점으로 둔다(닫기 경고의 [계속 쓰기][닫기]).
 */
export default function ConfirmDialog({
  title,
  body,
  children,
  confirmLabel = '확인',
  cancelLabel = '취소',
  onConfirm,
  onCancel,
  danger = false,
  primaryFirst = false,
  confirmDisabled = false,
  cancelDisabled = false,
  closeOnBackdrop = true,
  className = 'w-full max-w-sm',
}) {
  const firstBtnRef = useRef(null)
  const firstClass = primaryFirst ? 'px-btn flex-1' : 'px-btn-sec flex-1'
  const secondClass = danger
    ? 'px-btn-danger flex-1'
    : primaryFirst
      ? 'px-btn-sec flex-1'
      : 'px-btn flex-1'

  return (
    <Dialog
      variant="pixel"
      showClose={false}
      title={title}
      onClose={onCancel}
      closeOnBackdrop={closeOnBackdrop}
      initialFocusRef={firstBtnRef}
      className={className}
    >
      {body && <p className="text-[0.9375rem] leading-relaxed text-dark">{body}</p>}
      {children}
      <div className="px-dlg-foot">
        <button
          ref={firstBtnRef}
          type="button"
          onClick={onCancel}
          disabled={cancelDisabled}
          className={firstClass}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={confirmDisabled}
          className={secondClass}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  )
}
