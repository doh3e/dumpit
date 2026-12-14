import { useCallback, useId, useMemo, useRef, useState } from 'react'
import api, { getApiErrorMessage } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { getCategory, TASK_CATEGORIES } from '../constants/categories'
import Dialog from './Dialog'
import ConfirmDialog from './common/ConfirmDialog'
import { DraftRestoredStrip, PixelDateTimeSplit } from './common/PixelControls'
import { PixelCheckbox } from './common/PixelCheckbox'
import PixelIcon from './common/PixelIcon'
import { EstimatedMinutesField } from './TaskTimeInputs'
import DeadlineModeField from './DeadlineModeField'
import { getTodayDeadline } from '../utils/deadlineMode'
import useAiUsage, { dispatchAiUsed } from '../hooks/useAiUsage'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import useDraftGuard from '../hooks/useDraftGuard'

function formatDateTimeInput(d) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function getMinDeadlineInput() {
  return formatDateTimeInput(new Date())
}

function getDefaultStartTime() {
  const d = new Date()
  const m = d.getMinutes()
  if (m === 0) {
    // 정각이면 그대로
  } else if (m <= 30) {
    d.setMinutes(30, 0, 0)
  } else {
    d.setHours(d.getHours() + 1, 0, 0, 0)
  }
  return formatDateTimeInput(d)
}

export default function AddTaskModal({ onClose, onCreated }) {
  const auth = useAuth()
  const toast = useToast()
  const aiUsage = useAiUsage()
  const titleId = useId()
  const titleErrorId = useId()
  const descriptionId = useId()
  const titleRef = useRef(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [useStartTime, setUseStartTime] = useState(false)
  const [startTime, setStartTime] = useState('')
  const [deadlineMode, setDeadlineMode] = useState('AI')
  const [deadline, setDeadline] = useState('')
  const [useEstimatedMinutes, setUseEstimatedMinutes] = useState(false)
  const [estimatedMinutes, setEstimatedMinutes] = useState('')
  const [category, setCategory] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const showError = (msg) => {
    if (toast?.showToast) toast.showToast(msg, 'error')
    else notifyToast(msg, 'error')
  }

  const formValues = useMemo(() => ({
    title,
    description,
    useStartTime,
    startTime,
    deadlineMode,
    deadline,
    useEstimatedMinutes,
    estimatedMinutes,
    category,
  }), [title, description, useStartTime, startTime, deadlineMode, deadline, useEstimatedMinutes, estimatedMinutes, category])

  const dirty = Boolean(title.trim() || description.trim())

  const handleRestore = useCallback((draft) => {
    if (typeof draft.title === 'string') setTitle(draft.title)
    if (typeof draft.description === 'string') setDescription(draft.description)
    if (typeof draft.useStartTime === 'boolean') setUseStartTime(draft.useStartTime)
    if (typeof draft.startTime === 'string') setStartTime(draft.startTime)
    if (typeof draft.deadlineMode === 'string') setDeadlineMode(draft.deadlineMode)
    if (typeof draft.deadline === 'string') setDeadline(draft.deadline)
    if (typeof draft.useEstimatedMinutes === 'boolean') setUseEstimatedMinutes(draft.useEstimatedMinutes)
    if (draft.estimatedMinutes !== undefined) setEstimatedMinutes(String(draft.estimatedMinutes ?? ''))
    if (typeof draft.category === 'string') setCategory(draft.category)
  }, [])

  const handleDiscard = useCallback(() => {
    setTitle('')
    setDescription('')
    setUseStartTime(false)
    setStartTime('')
    setDeadlineMode('AI')
    setDeadline('')
    setUseEstimatedMinutes(false)
    setEstimatedMinutes('')
    setCategory('')
    setFieldErrors({})
  }, [])

  const guard = useDraftGuard({
    accountKey: auth?.user?.email,
    formKey: 'task:new',
    values: formValues,
    dirty,
    onRestore: handleRestore,
    onDiscard: handleDiscard,
    onClose,
  })

  const clearError = (field) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev))
  }

  const handleModeChange = (mode) => {
    setDeadlineMode(mode)
    clearError('deadline')
    if (mode === 'CUSTOM' && !deadline) setDeadline(getTodayDeadline())
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const nextErrors = {}
    if (!title.trim()) {
      nextErrors.title = '할 일을 적어 주세요.'
    }
    if (deadlineMode === 'CUSTOM' && !deadline) {
      nextErrors.deadline = '마감 시간을 입력하거나 다른 마감 옵션을 선택해 주세요.'
    }
    const effectiveDeadline =
      deadlineMode === 'CUSTOM' ? deadline
      : deadlineMode === 'TODAY' ? getTodayDeadline()
      : ''
    if (!nextErrors.deadline && effectiveDeadline && new Date(effectiveDeadline) <= new Date()) {
      nextErrors.deadline = '마감일시는 현재 시간 이후로 설정해야 해요.'
    }
    if (!nextErrors.deadline && useStartTime && startTime && effectiveDeadline && new Date(effectiveDeadline) <= new Date(startTime)) {
      nextErrors.deadline = '마감 시간은 시작 시간 이후로 설정해 주세요.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setFieldErrors({})
    setSaving(true)
    try {
      await api.post('/tasks', {
        title: title.trim(),
        description: description.trim() || null,
        startTime: useStartTime ? (startTime || null) : null,
        deadline: effectiveDeadline || null,
        noDeadline: deadlineMode === 'NONE',
        estimatedMinutes: useEstimatedMinutes && estimatedMinutes ? parseInt(estimatedMinutes) : null,
        category: category || null,
      })
      guard.clearSavedDraft()
      dispatchAiUsed()
      onCreated()
    } catch (err) {
      showError(getApiErrorMessage(err, '태스크 생성에 실패했어요. 다시 시도해 주세요.'))
    } finally {
      setSaving(false)
    }
  }

  const selectedCategoryLabel = category ? getCategory(category).label : 'AI 자동'

  return (
    <>
      <Dialog
        variant="pixel"
        onClose={guard.requestClose}
        title="태스크 추가"
        className="w-full max-w-md"
        initialFocusRef={titleRef}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
          {guard.restored && <DraftRestoredStrip onDiscard={guard.discardDraft} />}

          <div>
            <label htmlFor={titleId} className="block text-xs font-bold text-sub mb-1">할 일</label>
            <input
              id={titleId}
              ref={titleRef}
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                clearError('title')
              }}
              placeholder="어떤 일을 해야 하나요?"
              maxLength={200}
              aria-invalid={fieldErrors.title ? 'true' : undefined}
              aria-describedby={fieldErrors.title ? titleErrorId : undefined}
              className="px-field"
            />
            {fieldErrors.title && (
              <p id={titleErrorId} role="alert" className="px-field-err">{fieldErrors.title}</p>
            )}
          </div>

          <div>
            <label htmlFor={descriptionId} className="block text-xs font-bold text-sub mb-1">메모 (선택)</label>
            <textarea
              id={descriptionId}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="추가 정보가 있다면 적어 주세요."
              rows={2}
              maxLength={1000}
              className="px-field px-field-area"
            />
          </div>

          <div aria-hidden="true" className="px-dots" />

          <div className="space-y-3">
            <DeadlineModeField
              mode={deadlineMode}
              onModeChange={handleModeChange}
              deadline={deadline}
              onDeadlineChange={(e) => {
                setDeadline(e.target.value)
                clearError('deadline')
              }}
              minDeadline={getMinDeadlineInput()}
              error={fieldErrors.deadline}
            />

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div className="inline-flex min-h-[40px] items-center gap-2.5">
                <PixelCheckbox
                  checked={useStartTime}
                  label="시작 시간 입력"
                  onChange={(checked) => {
                    setUseStartTime(checked)
                    if (checked) setStartTime((prev) => prev || getDefaultStartTime())
                    else setStartTime('')
                    clearError('deadline')
                  }}
                />
                <span className="text-sm text-dark">시작 시간 입력</span>
              </div>
              <div className="inline-flex min-h-[40px] items-center gap-2.5">
                <PixelCheckbox
                  checked={useEstimatedMinutes}
                  label="예상 시간 직접 입력"
                  onChange={(checked) => {
                    setUseEstimatedMinutes(checked)
                    if (!checked) setEstimatedMinutes('')
                  }}
                />
                <span className="text-sm text-dark">예상 시간 직접 입력</span>
              </div>
            </div>

            {useStartTime && (
              <PixelDateTimeSplit
                dateLabel="시작 날짜"
                timeLabel="시작 시각"
                value={startTime}
                defaultTimeWhenEmpty="09:00"
                onChange={(nextValue) => {
                  setStartTime(nextValue)
                  clearError('deadline')
                }}
                onClear={() => setStartTime('')}
              />
            )}

            {useEstimatedMinutes && (
              <EstimatedMinutesField
                label="예상 시간"
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
              />
            )}
          </div>

          <div aria-hidden="true" className="px-dots" />

          <div>
            <div className="flex items-baseline gap-2 mb-1">
              <span className="text-xs font-bold text-sub">카테고리</span>
              <span className="text-xs text-sub">비워두면 AI가 자동 분류</span>
              <span className="ml-auto text-xs font-bold text-dark">{selectedCategoryLabel}</span>
            </div>
            <div role="group" aria-label="카테고리" className="px-cats">
              <button
                type="button"
                onClick={() => setCategory('')}
                aria-label="AI 자동"
                title="AI 자동"
                aria-pressed={category === ''}
                className="px-cat-btn px-hit"
              >
                <PixelIcon name="sparkle" size={24} />
              </button>
              {TASK_CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCategory(c.value)}
                  aria-label={c.label}
                  title={c.label}
                  aria-pressed={category === c.value}
                  className="px-cat-btn px-hit"
                >
                  <PixelIcon name={c.icon} cat={c.icon} size={24} />
                </button>
              ))}
            </div>
          </div>

          <div className="px-dlg-foot">
            <span className="inline-flex items-center gap-1 font-dungeon text-[0.8125rem] text-sub whitespace-nowrap">
              <PixelIcon name="energy" size={24} />
              1점 사용{aiUsage.usage ? ` · 남은 ${aiUsage.usage.remaining}` : ''}
            </span>
            <span className="flex-1" />
            <button
              type="submit"
              disabled={!title.trim() || saving || !aiUsage.hasEnough(1)}
              className="px-btn"
            >
              {saving ? 'AI 분석 중...' : '추가하기'}
            </button>
          </div>
        </form>
      </Dialog>

      {guard.confirmingClose && <ConfirmDialog {...guard.guardDialogProps} />}
    </>
  )
}
