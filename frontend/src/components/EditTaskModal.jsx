import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import api, { getApiErrorMessage } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { TASK_CATEGORIES, getCategory } from '../constants/categories'
import Dialog from './Dialog'
import ConfirmDialog from './common/ConfirmDialog'
import { DraftRestoredStrip, PixelDateTimeSplit, PixelMeter } from './common/PixelControls'
import { PixelCheckbox } from './common/PixelCheckbox'
import PixelIcon from './common/PixelIcon'
import SubtaskProposalModal from './SubtaskProposalModal'
import { EstimatedMinutesField } from './TaskTimeInputs'
import DeadlineModeField from './DeadlineModeField'
import { StickerSlot, StickerTray } from './sticker/StickerSlot'
import { getTodayDeadline } from '../utils/deadlineMode'
import useAiUsage, { dispatchAiUsed } from '../hooks/useAiUsage'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import useDraftGuard from '../hooks/useDraftGuard'
import { effectivePriority } from '../utils/priority'
import { buildPriorityPatch } from '../utils/priorityPatch'

function formatDateTimeInput(d) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function getMinDeadlineInput() {
  return formatDateTimeInput(new Date())
}

function TaskIdeaSource({ taskId }) {
  const [parentTitle, setParentTitle] = useState(null)
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const { data } = await api.get(`/ideas/task-source/${taskId}`, { silent: true })
        if (active) setParentTitle(data.parentTitle)
      } catch {
        // 출처를 조회할 수 없어도 할 일은 편집할 수 있다.
      }
    }
    void load()
    return () => { active = false }
  }, [taskId])
  return parentTitle ? <p className="break-words text-sm text-sub">상위 아이디어 · {parentTitle}</p> : null
}

export default function EditTaskModal({ task, onClose, onUpdated, onStickerChange }) {
  const auth = useAuth()
  const toast = useToast()
  const aiUsage = useAiUsage()
  const titleId = useId()
  const titleErrorId = useId()
  const descriptionId = useId()
  const priorityLabelId = useId()
  const titleRef = useRef(null)
  const stickerTrayId = useId()
  const stickerSlotRef = useRef(null)
  const [stickerOpen, setStickerOpen] = useState(false)
  const [showSplit, setShowSplit] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const initialDeadline = task.deadline ? task.deadline.slice(0, 16) : ''
  const initialStartTime = task.startTime ? task.startTime.slice(0, 16) : ''
  const initialDeadlineMode = task.deadline ? 'CUSTOM' : 'NONE'
  const initialUseStartTime = !!initialStartTime
  const initialUseEstimatedMinutes = task.estimatedMinutes != null
  const initialEstimatedMinutes = task.estimatedMinutes ?? ''
  const initialPriorityScore = task.userPriorityScore ?? task.aiPriorityScore ?? 0.5
  const initialCategory = task.category || 'OTHER'
  const initialTitle = task.title || ''
  const initialDescription = task.description || ''

  const [title, setTitle] = useState(initialTitle)
  const [description, setDescription] = useState(initialDescription)
  const [deadline, setDeadline] = useState(initialDeadline)
  const [deadlineMode, setDeadlineMode] = useState(initialDeadlineMode)
  const [useStartTime, setUseStartTime] = useState(initialUseStartTime)
  const [startTime, setStartTime] = useState(initialStartTime)
  const [useEstimatedMinutes, setUseEstimatedMinutes] = useState(initialUseEstimatedMinutes)
  const [estimatedMinutes, setEstimatedMinutes] = useState(initialEstimatedMinutes)
  const [priorityScore, setPriorityScore] = useState(initialPriorityScore)
  const [category, setCategory] = useState(initialCategory)
  const lockedCategory = getCategory(task.category)
  const isUserOverridden = task.userPriorityScore != null
  // 막대를 실제로 움직였을 때만 지정값을 저장한다 — 저장만으로 자동 조정이 꺼지는 함정 방지
  const [priorityDirty, setPriorityDirty] = useState(false)
  const [clearOverride, setClearOverride] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [reanalyzing, setReanalyzing] = useState(false)

  const showError = (msg) => {
    if (toast?.showToast) toast.showToast(msg, 'error')
    else notifyToast(msg, 'error')
  }

  const formValues = useMemo(() => ({
    title,
    description,
    deadline,
    deadlineMode,
    useStartTime,
    startTime,
    useEstimatedMinutes,
    estimatedMinutes,
    priorityScore,
    priorityDirty,
    clearOverride,
    category,
  }), [title, description, deadline, deadlineMode, useStartTime, startTime, useEstimatedMinutes, estimatedMinutes, priorityScore, priorityDirty, clearOverride, category])

  const dirty = (
    title !== initialTitle
    || description !== initialDescription
    || deadline !== initialDeadline
    || deadlineMode !== initialDeadlineMode
    || useStartTime !== initialUseStartTime
    || startTime !== initialStartTime
    || useEstimatedMinutes !== initialUseEstimatedMinutes
    || String(estimatedMinutes ?? '') !== String(initialEstimatedMinutes ?? '')
    || category !== initialCategory
    || priorityDirty
    || clearOverride
  )

  const handleRestore = useCallback((draft) => {
    if (typeof draft.title === 'string') setTitle(draft.title)
    if (typeof draft.description === 'string') setDescription(draft.description)
    if (typeof draft.deadline === 'string') setDeadline(draft.deadline)
    if (typeof draft.deadlineMode === 'string') setDeadlineMode(draft.deadlineMode)
    if (typeof draft.useStartTime === 'boolean') setUseStartTime(draft.useStartTime)
    if (typeof draft.startTime === 'string') setStartTime(draft.startTime)
    if (typeof draft.useEstimatedMinutes === 'boolean') setUseEstimatedMinutes(draft.useEstimatedMinutes)
    if (draft.estimatedMinutes !== undefined) setEstimatedMinutes(draft.estimatedMinutes ?? '')
    if (typeof draft.priorityScore === 'number') setPriorityScore(draft.priorityScore)
    if (typeof draft.priorityDirty === 'boolean') setPriorityDirty(draft.priorityDirty)
    if (typeof draft.clearOverride === 'boolean') setClearOverride(draft.clearOverride)
    if (typeof draft.category === 'string') setCategory(draft.category)
  }, [])

  const handleDiscard = useCallback(() => {
    setTitle(initialTitle)
    setDescription(initialDescription)
    setDeadline(initialDeadline)
    setDeadlineMode(initialDeadlineMode)
    setUseStartTime(initialUseStartTime)
    setStartTime(initialStartTime)
    setUseEstimatedMinutes(initialUseEstimatedMinutes)
    setEstimatedMinutes(initialEstimatedMinutes)
    setPriorityScore(initialPriorityScore)
    setPriorityDirty(false)
    setClearOverride(false)
    setCategory(initialCategory)
    setFieldErrors({})
  }, [
    initialTitle, initialDescription, initialDeadline, initialDeadlineMode,
    initialUseStartTime, initialStartTime, initialUseEstimatedMinutes,
    initialEstimatedMinutes, initialPriorityScore, initialCategory,
  ])

  const guard = useDraftGuard({
    accountKey: auth?.user?.email,
    formKey: `task:edit:${task.taskId}`,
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
    if (!nextErrors.deadline && effectiveDeadline && effectiveDeadline !== initialDeadline && new Date(effectiveDeadline) <= new Date()) {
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
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        deadline: effectiveDeadline || null,
        noDeadline: deadlineMode === 'NONE',
        estimatedMinutes: useEstimatedMinutes && estimatedMinutes ? parseInt(estimatedMinutes) : null,
        // 루틴 태스크의 카테고리는 서버가 무시하므로 보내지 않는다
        ...(task.routineId ? {} : { category }),
        startTime: useStartTime ? (startTime || null) : null,
        ...buildPriorityPatch(priorityDirty, clearOverride, priorityScore),
      }
      // 원래 고정이었거나 사용자가 시작시간을 바꾼 경우만 고정 — 마감에서 파생된 슬롯이 편집 저장으로 잠기지 않게
      payload.isLocked = Boolean(useStartTime && startTime && (task.isLocked || startTime !== initialStartTime))
      const res = await api.patch(`/tasks/${task.taskId}`, payload)
      guard.clearSavedDraft()
      onUpdated(res.data)
    } catch (err) {
      showError(getApiErrorMessage(err, '수정에 실패했어요. 다시 시도해 주세요.'))
    } finally {
      setSaving(false)
    }
  }

  // 막대(지정/AI 중요도)와 별개로, 저장 시 실제 적용될 실효값(마감 긴급도 반영)을 미리 보여준다.
  // 힌트의 지정값은 "저장 후 서버에 남을 값"과 일치해야 한다 — 재분석 직후(dirty 아님)에는
  // 막대가 새 AI값을 보여줘도 서버의 기존 지정값이 유지되므로 그 값을 기준으로 계산한다.
  const pinnedValue = priorityDirty
    ? priorityScore
    : (!clearOverride && isUserOverridden ? task.userPriorityScore : null)
  const pinnedMode = pinnedValue != null
  const hintDeadline =
    deadlineMode === 'CUSTOM' ? (deadline || null)
    : deadlineMode === 'TODAY' ? getTodayDeadline()
    : null
  const effectiveHint = effectivePriority({
    userPriorityScore: pinnedValue,
    aiPriorityScore: priorityScore,
    deadline: hintDeadline,
  })

  const closeStickerTray = () => {
    setStickerOpen(false)
    stickerSlotRef.current?.focus()
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await api.delete(`/tasks/${task.taskId}`)
      guard.clearSavedDraft()
      setConfirmDelete(false)
      onUpdated()
    } catch (err) {
      setConfirmDelete(false)
      showError(getApiErrorMessage(err, '삭제에 실패했어요.'))
    } finally {
      setDeleting(false)
    }
  }

  const handleReanalyze = async () => {
    setReanalyzing(true)
    try {
      const res = await api.post(`/tasks/${task.taskId}/reanalyze`)
      setPriorityScore(res.data.aiPriorityScore ?? 0.5)
      setPriorityDirty(false) // 재분석 결과는 지정이 아니다 — 저장해도 pin되지 않게
      dispatchAiUsed()
    } catch (err) {
      showError(getApiErrorMessage(err, 'AI 재분석에 실패했어요.'))
    } finally {
      setReanalyzing(false)
    }
  }

  return (
    <>
      <Dialog
        onClose={guard.requestClose}
        title="태스크 수정"
        className="w-full max-w-md"
        initialFocusRef={titleRef}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {!task.routineId && !task.parentTaskId && <TaskIdeaSource key={task.taskId} taskId={task.taskId} />}
          {guard.restored && <DraftRestoredStrip onDiscard={guard.discardDraft} />}

          <div>
            <label htmlFor={titleId} className="block text-xs font-bold text-sub mb-1">할 일</label>
            <div className="flex items-center gap-2">
              <input
                id={titleId}
                ref={titleRef}
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  clearError('title')
                }}
                maxLength={200}
                aria-invalid={fieldErrors.title ? 'true' : undefined}
                aria-describedby={fieldErrors.title ? titleErrorId : undefined}
                className="px-field min-w-0 flex-1"
              />
              {/* 폼 상태로 복사하지 않는다 — 열린 동안 부모가 바꾼 stickerCode(낙관 갱신·롤백)를 그대로 보여야 한다 */}
              {onStickerChange && (
                <StickerSlot
                  ref={stickerSlotRef}
                  trayId={stickerTrayId}
                  current={task.stickerCode}
                  open={stickerOpen}
                  onToggle={() => setStickerOpen((open) => !open)}
                />
              )}
            </div>
            {fieldErrors.title && (
              <p id={titleErrorId} role="alert" className="px-field-err">{fieldErrors.title}</p>
            )}
            {onStickerChange && stickerOpen && (
              <div className="mt-2">
                <StickerTray
                  id={stickerTrayId}
                  current={task.stickerCode}
                  onSelect={(code) => {
                    onStickerChange({ taskId: task.taskId, stickerCode: code })
                    closeStickerTray()
                  }}
                  onClose={closeStickerTray}
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor={descriptionId} className="block text-xs font-bold text-sub mb-1">메모 (선택)</label>
            <textarea
              id={descriptionId}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={1000}
              className="px-field px-field-area"
            />
          </div>

          <div aria-hidden="true" className="px-dots" />

          <div className="space-y-2">
            <DeadlineModeField
              mode={deadlineMode}
              onModeChange={handleModeChange}
              deadline={deadline}
              onDeadlineChange={(e) => {
                setDeadline(e.target.value)
                clearError('deadline')
              }}
              minDeadline={!deadline || new Date(deadline) > new Date() ? getMinDeadlineInput() : undefined}
              error={fieldErrors.deadline}
            />

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div className="inline-flex min-h-[40px] items-center gap-2">
                <PixelCheckbox
                  checked={useStartTime}
                  label="시작 시간 입력"
                  onChange={(checked) => {
                    setUseStartTime(checked)
                    if (!checked) setStartTime('')
                    clearError('deadline')
                  }}
                />
                <span className="text-sm text-dark">시작 시간 입력</span>
              </div>
              <div className="inline-flex min-h-[40px] items-center gap-2">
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
              {!task.routineId && (
                <span className="ml-auto text-xs font-bold text-dark">{getCategory(category).label}</span>
              )}
            </div>
            {task.routineId ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-dark">
                  <PixelIcon name={lockedCategory.icon} cat={lockedCategory.icon} size={24} />
                  {lockedCategory.label}
                </span>
                <span className="text-xs text-sub">루틴 태스크의 카테고리는 루틴에서 바꿀 수 있어요.</span>
              </div>
            ) : (
              <div role="group" aria-label="카테고리" className="px-cats">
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
            )}
          </div>

          <div>
            <div className="flex items-baseline gap-2 mb-1">
              <span id={priorityLabelId} className="text-xs font-bold text-sub">중요도</span>
              {isUserOverridden && !clearOverride && (
                <button
                  type="button"
                  onClick={() => {
                    setPriorityScore(task.aiPriorityScore ?? 0.5)
                    setPriorityDirty(false)
                    setClearOverride(true)
                  }}
                  className="px-tbtn px-tbtn-inline"
                >
                  AI 점수로 초기화
                </button>
              )}
              <span className="ml-auto font-dungeon text-sm text-dark">{Math.round(priorityScore * 100)}점</span>
            </div>
            <PixelMeter
              labelledBy={priorityLabelId}
              value={priorityScore * 100}
              onChange={(next) => {
                setPriorityScore(next / 100)
                setPriorityDirty(true)
                setClearOverride(false)
              }}
              className="relative"
            />
            <p className="px-field-help">
              마감 반영 실효 {Math.round(effectiveHint * 100)}점{pinnedMode ? ' · 지정값 기준' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <span className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={reanalyzing || !aiUsage.hasEnough(1)}
                onClick={handleReanalyze}
                className="px-tbtn px-tbtn-start"
              >
                {reanalyzing ? 'AI 분석 중...' : 'AI 우선순위 재분석'}
              </button>
              <span className="font-dungeon text-[0.8125rem] text-sub">1점</span>
            </span>

            {!task.parentTaskId && (
              <span className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSplit(true)}
                  disabled={!aiUsage.hasEnough(3)}
                  className="px-tbtn px-tbtn-start"
                >
                  AI로 쪼개기
                </button>
                <span className="font-dungeon text-[0.8125rem] text-sub">3점</span>
              </span>
            )}
          </div>

          <div className="px-dlg-foot">
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-btn-sec px-btn-sec-danger"
            >
              삭제
            </button>
            <span className="flex-1" />
            <button
              type="submit"
              disabled={!title.trim() || saving}
              className="px-btn"
            >
              {saving ? '저장 중...' : '저장'}
            </button>
          </div>
        </form>
      </Dialog>

      {confirmDelete && (
        <ConfirmDialog
          title="할 일 삭제"
          body={`‘${task.title}’를 삭제할까요?`}
          cancelLabel="취소"
          confirmLabel="삭제"
          danger
          confirmDisabled={deleting}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        />
      )}

      {guard.confirmingClose && <ConfirmDialog {...guard.guardDialogProps} />}

      {showSplit && (
        <SubtaskProposalModal
          task={task}
          onClose={() => setShowSplit(false)}
          onCreated={() => {
            setShowSplit(false)
            guard.clearSavedDraft()
            onUpdated()
          }}
        />
      )}
    </>
  )
}
