import { useId, useMemo, useRef, useState } from 'react'
import api, { getApiErrorMessage, isErrorToasted } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { useAuth } from '../hooks/useAuth'
import useDraftGuard from '../hooks/useDraftGuard'
import Dialog from './Dialog'
import ConfirmDialog from './common/ConfirmDialog'
import { DraftRestoredStrip } from './common/PixelControls'

const MAX_SUBJECT = 200
const MAX_MESSAGE = 3000

export default function ContactModal({ onClose }) {
  const { user } = useAuth()
  const subjectId = useId()
  const messageId = useId()
  const subjectRef = useRef(null)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState(null)

  const accountKey = user?.email || (user?.userId != null ? String(user.userId) : undefined)
  const draftValues = useMemo(() => ({ subject, message }), [subject, message])
  const isDirty = !submitted && Boolean(subject.trim() || message.trim())

  const draftGuard = useDraftGuard({
    accountKey,
    formKey: 'contact:new',
    values: draftValues,
    dirty: isDirty,
    enabled: !submitted,
    onRestore: (saved) => {
      if (typeof saved?.subject === 'string') setSubject(saved.subject)
      if (typeof saved?.message === 'string') setMessage(saved.message)
    },
    onDiscard: () => {
      setSubject('')
      setMessage('')
      setError(null)
    },
    onClose,
  })

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!subject.trim() || !message.trim()) return

    setSubmitting(true)
    setError(null)
    try {
      await api.post('/inquiries', {
        subject: subject.trim(),
        message: message.trim(),
      })
      draftGuard.clearSavedDraft()
      setSubmitted(true)
    } catch (err) {
      const msg = getApiErrorMessage(err, '문의를 보내지 못했어요. 잠시 후 다시 시도해 주세요.')
      setError(msg)
      if (!isErrorToasted?.(err)) notifyToast(msg, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Dialog
        onClose={submitted ? onClose : draftGuard.requestClose}
        title="문의하기"
        variant="pixel"
        showClose={!submitted}
        className="w-full max-w-md"
        initialFocusRef={subjectRef}
      >
        {submitted ? (
          <div>
            <p className="font-galmuri text-base font-bold text-dark">문의를 보냈어요.</p>
            <p className="mt-2 text-sm leading-relaxed text-sub">
              {user?.email
                ? `${user.email}로 접수 안내 메일을 보냈어요.`
                : '접수 안내 메일을 보냈어요.'}
              <br />
              영업일 기준 1~3일 안에 답변해 드릴게요.
            </p>
            <div className="px-dlg-foot">
              <span className="flex-1" />
              <button type="button" onClick={onClose} className="px-btn">
                확인
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {draftGuard.restored && (
              <DraftRestoredStrip onDiscard={draftGuard.discardDraft} />
            )}

            {user?.email && (
              <p className="text-xs text-sub">
                답변은 <strong className="font-bold text-dark">{user.email}</strong>로 보내 드려요.
              </p>
            )}

            <div>
              <label htmlFor={subjectId} className="mb-1 block text-xs font-bold text-sub">
                제목
              </label>
              <input
                id={subjectId}
                ref={subjectRef}
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={MAX_SUBJECT}
                placeholder="간단한 제목을 입력해 주세요"
                className="px-field"
                disabled={!user}
                required
              />
            </div>

            <div>
              <label htmlFor={messageId} className="mb-1 block text-xs font-bold text-sub">
                내용
              </label>
              <textarea
                id={messageId}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={6}
                maxLength={MAX_MESSAGE}
                placeholder="겪으신 상황을 자세히 적어 주세요"
                className="px-field px-field-area"
                disabled={!user}
                required
              />
              <p className="mt-1 text-right font-dungeon text-xs text-sub">
                {message.length.toLocaleString('ko-KR')} / {MAX_MESSAGE.toLocaleString('ko-KR')}
              </p>
            </div>

            <p className="text-xs leading-relaxed text-sub">
              문의 내용과 처리 내역은{' '}
              <a
                href="/privacy"
                target="_blank"
                rel="noreferrer"
                className="text-primary underline"
              >
                개인정보처리방침
              </a>
              에 따라 처리 완료 후 1년간 보관돼요.
            </p>

            {error && (
              <p role="alert" className="px-field-err">
                {error}
              </p>
            )}

            <div className="px-dlg-foot">
              <span className="flex-1" />
              <button
                type="submit"
                disabled={!user || !subject.trim() || !message.trim() || submitting}
                className="px-btn"
              >
                {submitting ? '전송 중...' : '문의 보내기'}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      {draftGuard.confirmingClose && <ConfirmDialog {...draftGuard.guardDialogProps} />}
    </>
  )
}
