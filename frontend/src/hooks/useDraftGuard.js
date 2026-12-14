import { useCallback, useEffect, useRef, useState } from 'react'
import { clearFormDraft, readFormDraft, writeFormDraft } from '../services/formDraft'

export const DRAFT_GUARD_TITLE = '저장하지 않은 내용'
export const DRAFT_GUARD_BODY = '닫아도 임시저장돼요. 인터넷 창을 끄거나 데스크톱 앱을 종료하면 사라져요.'

/**
 * 글 쓰는 창 세션 임시저장 + 닫기 경고 훅 (설계 §5, §9.1).
 */
export default function useDraftGuard({
  accountKey,
  formKey,
  values,
  dirty,
  onRestore,
  onDiscard,
  onClose,
  enabled = true,
}) {
  const [restored, setRestored] = useState(false)
  const [confirmingClose, setConfirmingClose] = useState(false)
  const onRestoreRef = useRef(onRestore)
  const onDiscardRef = useRef(onDiscard)
  const onCloseRef = useRef(onClose)
  onRestoreRef.current = onRestore
  onDiscardRef.current = onDiscard
  onCloseRef.current = onClose

  const serialized = JSON.stringify(values)
  const lastSavedRef = useRef(serialized)
  const clearedBySaveRef = useRef(false)
  const restoredValuesRef = useRef(null)

  // 마운트 시 세션 임시저장 복원
  useEffect(() => {
    clearedBySaveRef.current = false
    if (!enabled || !accountKey || !formKey) return
    const saved = readFormDraft(accountKey, formKey)
    if (saved) {
      restoredValuesRef.current = JSON.stringify(saved)
      setRestored(true)
      onRestoreRef.current?.(saved)
    }
  }, [accountKey, formKey, enabled])

  // 편집 중 자동 임시저장 (초기 마운트 값과 달라졌을 때만 저장/정리)
  useEffect(() => {
    if (!enabled || !accountKey || !formKey || clearedBySaveRef.current) return
    if (serialized === lastSavedRef.current) return
    lastSavedRef.current = serialized
    // 복원 직후의 상태 반영이 이미 같은 초안이면 불필요한 삭제 방지
    if (restoredValuesRef.current && serialized === restoredValuesRef.current) {
      restoredValuesRef.current = null
      return
    }
    restoredValuesRef.current = null
    if (dirty) {
      writeFormDraft(accountKey, formKey, values)
    } else {
      clearFormDraft(accountKey, formKey)
    }
    // values는 serialized와 동치
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountKey, formKey, enabled, dirty, serialized])

  // 열려 있고 수정 내용이 있는 동안 브라우저/창 종료 경고
  useEffect(() => {
    if (!enabled || !dirty) return undefined
    const handleBeforeUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [enabled, dirty])

  const requestClose = useCallback(() => {
    if (enabled && dirty) {
      setConfirmingClose(true)
      return
    }
    onCloseRef.current?.()
  }, [enabled, dirty])

  const keepEditing = useCallback(() => {
    setConfirmingClose(false)
  }, [])

  const confirmClose = useCallback(() => {
    setConfirmingClose(false)
    onCloseRef.current?.()
  }, [])

  const discardDraft = useCallback(() => {
    if (accountKey && formKey) clearFormDraft(accountKey, formKey)
    setRestored(false)
    onDiscardRef.current?.()
  }, [accountKey, formKey])

  const clearSavedDraft = useCallback(() => {
    clearedBySaveRef.current = true
    if (accountKey && formKey) clearFormDraft(accountKey, formKey)
    setRestored(false)
  }, [accountKey, formKey])

  const guardDialogProps = {
    title: DRAFT_GUARD_TITLE,
    body: DRAFT_GUARD_BODY,
    cancelLabel: '계속 쓰기',
    confirmLabel: '닫기',
    primaryFirst: true,
    onCancel: keepEditing,
    onConfirm: confirmClose,
  }

  return {
    restored,
    confirmingClose,
    requestClose,
    keepEditing,
    confirmClose,
    discardDraft,
    clearSavedDraft,
    guardDialogProps,
  }
}
