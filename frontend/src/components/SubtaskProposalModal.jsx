import { useEffect, useId, useState } from 'react'
import api, { getApiErrorMessage } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import Dialog from './Dialog'
import { PixelCheckbox } from './common/PixelCheckbox'
import PixelIcon from './common/PixelIcon'
import useAiUsage, { dispatchAiUsed } from '../hooks/useAiUsage'
import { useToast } from '../hooks/useToast'

export default function SubtaskProposalModal({ task, onClose, onCreated }) {
  const aiUsage = useAiUsage()
  const toast = useToast()
  const estimatedMinutesId = useId()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [submitError, setSubmitError] = useState(null)
  const [subtasks, setSubtasks] = useState([])

  const showError = (msg) => {
    if (toast?.showToast) toast.showToast(msg, 'error')
    else notifyToast(msg, 'error')
  }

  useEffect(() => {
    api.post(`/tasks/${task.taskId}/split/propose`)
      .then((res) => {
        const proposed = (res.data.subtasks || []).map((s) => ({
          title: s.title || '',
          description: s.description || '',
          estimatedMinutes: s.estimatedMinutes ?? '',
          include: true,
        }))
        setSubtasks(proposed)
      })
      .then(() => dispatchAiUsed())
      .catch((err) => setError(getApiErrorMessage(err, 'AI 분할 제안에 실패했어요. 다시 시도해 주세요.')))
      .finally(() => setLoading(false))
  }, [task.taskId])

  const updateField = (idx, key, value) => {
    setSubmitError(null)
    setSubtasks((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, [key]: value } : s))
    )
  }

  const handleSubmit = async () => {
    const selected = subtasks
      .filter((s) => s.include && s.title.trim())
      .map((s) => ({
        title: s.title.trim(),
        description: s.description.trim() || null,
        estimatedMinutes: s.estimatedMinutes ? parseInt(s.estimatedMinutes) : null,
      }))

    if (selected.length === 0) {
      setSubmitError('최소 1개 이상의 서브태스크를 선택해 주세요.')
      return
    }

    setSubmitError(null)
    setSaving(true)
    try {
      await api.post(`/tasks/${task.taskId}/split`, { subtasks: selected })
      onCreated()
    } catch (err) {
      showError(getApiErrorMessage(err, '서브태스크 저장에 실패했어요.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog variant="pixel" onClose={onClose} title="태스크 쪼개기" className="w-full max-w-lg">
      <div className="space-y-4">
        <p className="text-xs font-semibold text-sub truncate">
          원본: {task.title}
        </p>

        {loading ? (
          <div className="text-center py-10">
            <p className="font-bold text-sub text-sm">AI가 쪼개는 중...</p>
          </div>
        ) : error ? (
          <div className="text-center py-10">
            <p role="alert" className="px-field-err">{error}</p>
          </div>
        ) : (
          <>
            <p className="px-field-help">
              저장하면 각 항목이 '{task.title}'의 하위 태스크로 만들어져요. 체크 해제하면 제외돼요.
            </p>

            <div className="space-y-3">
              {subtasks.map((s, idx) => (
                <div
                  key={idx}
                  className={`${idx > 0 ? 'px-dots pt-3' : ''} ${s.include ? '' : 'opacity-50'}`.trim()}
                >
                  <div className="flex items-start gap-3">
                    <div className="pt-2">
                      <PixelCheckbox
                        checked={s.include}
                        label="하위 태스크 포함"
                        onChange={(checked) => updateField(idx, 'include', checked)}
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <input
                        type="text"
                        aria-label="서브태스크 제목"
                        value={s.title}
                        onChange={(e) => updateField(idx, 'title', e.target.value)}
                        placeholder="서브태스크 제목"
                        maxLength={200}
                        className="px-field font-bold"
                        disabled={!s.include}
                      />
                      <textarea
                        aria-label="메모 (선택)"
                        value={s.description}
                        onChange={(e) => updateField(idx, 'description', e.target.value)}
                        rows={1}
                        placeholder="메모 (선택)"
                        maxLength={1000}
                        className="px-field px-field-area !min-h-[40px] text-xs"
                        disabled={!s.include}
                      />
                      <div className="flex items-center gap-2">
                        <label htmlFor={`${estimatedMinutesId}-${idx}`} className="text-xs font-bold text-sub">예상 시간</label>
                        <input
                          id={`${estimatedMinutesId}-${idx}`}
                          type="number"
                          value={s.estimatedMinutes}
                          onChange={(e) => updateField(idx, 'estimatedMinutes', e.target.value)}
                          min="1"
                          placeholder="30"
                          className="px-field px-field-num !min-h-[36px] !py-1 text-xs"
                          disabled={!s.include}
                        />
                        <span className="text-xs font-bold text-sub">분</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {submitError && <p role="alert" className="px-field-err">{submitError}</p>}
          </>
        )}

        <div className="px-dlg-foot">
          <span className="inline-flex items-center gap-1 font-dungeon text-[0.8125rem] text-sub whitespace-nowrap">
            <PixelIcon name="energy" size={24} />
            3점 사용{aiUsage.usage ? ` · 남은 ${aiUsage.usage.remaining}` : ''}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading || !!error || saving}
            className="px-btn"
          >
            {saving ? '저장 중...' : '선택한 항목 저장'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
