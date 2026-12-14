import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import api, { getApiErrorMessage } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { getUserSettings, saveUserSettings, subscribeUserSettings } from '../services/userSettings'
import useLiveRefresh, { createMutationGuard } from '../hooks/useLiveRefresh'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import useDraftGuard from '../hooks/useDraftGuard'
import { parseDate, toLocalDateString } from '../utils/dates'
import { TASK_CATEGORIES, getCategory } from '../constants/categories'
import Dialog from '../components/Dialog'
import ConfirmDialog from '../components/common/ConfirmDialog'
import { DraftRestoredStrip, PixelSwitch } from '../components/common/PixelControls'
import { PixelCheckbox } from '../components/common/PixelCheckbox'
import PixelIcon from '../components/common/PixelIcon'
import PixelMark from '../components/common/PixelMark'

const WEEK_DAYS = [
  { value: 1, label: '월' },
  { value: 2, label: '화' },
  { value: 3, label: '수' },
  { value: 4, label: '목' },
  { value: 5, label: '금' },
  { value: 6, label: '토' },
  { value: 7, label: '일' },
]

const MONTHLY_ORDINALS = [
  { value: 1, label: '첫째' },
  { value: 2, label: '둘째' },
  { value: 3, label: '셋째' },
  { value: 4, label: '넷째' },
  { value: 5, label: '다섯째' },
]

const REPEAT_TABS = [
  { id: 'DAILY', label: '매일' },
  { id: 'WEEKLY', label: '요일' },
  { id: 'MONTHLY', label: '날짜' },
  { id: 'MONTHLY_WEEKDAY', label: '주차' },
]

const MONTH_DAYS = Array.from({ length: 31 }, (_, index) => index + 1)

const HALF_HOUR_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, '0')
  const m = i % 2 === 0 ? '00' : '30'
  return `${h}:${m}`
})

const pad2 = (n) => String(n).padStart(2, '0')

const emptyForm = () => ({
  name: '',
  description: '',
  category: '',
  enabled: true,
  repeatType: 'DAILY',
  daysOfWeek: [],
  daysOfMonth: [],
  monthlyWeekOrdinal: 1,
  monthlyWeekDay: 1,
  runOnLastDayIfMissing: false,
  hasStartTime: false,
  startTime: '06:00',
  hasEndTime: false,
  endTime: '07:00',
  startDate: toLocalDateString(),
  endDate: '',
})

function formFromRoutine(routine) {
  return {
    name: routine.name || '',
    description: routine.description || '',
    category: routine.category || '',
    enabled: Boolean(routine.enabled),
    repeatType: routine.repeatType || 'DAILY',
    daysOfWeek: routine.daysOfWeek || [],
    daysOfMonth: routine.daysOfMonth || [],
    monthlyWeekOrdinal: routine.monthlyWeekOrdinal || 1,
    monthlyWeekDay: routine.monthlyWeekDay || 1,
    runOnLastDayIfMissing: Boolean(routine.runOnLastDayIfMissing),
    hasStartTime: Boolean(routine.routineStartTime || routine.createTime),
    startTime: (routine.routineStartTime || routine.createTime)?.slice(0, 5) || '06:00',
    hasEndTime: Boolean(routine.routineEndTime),
    endTime: routine.routineEndTime?.slice(0, 5) || '07:00',
    startDate: routine.startDate || toLocalDateString(),
    endDate: routine.endDate || '',
  }
}

function formatDate(value) {
  const date = parseDate(value)
  if (!date || Number.isNaN(date.getTime())) return '-'
  return date.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })
}

function formatDateTime(value) {
  const date = parseDate(value)
  if (!date || Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function formatRule(routine) {
  if (routine.repeatType === 'DAILY') return '매일'
  if (routine.repeatType === 'WEEKLY') {
    const labels = WEEK_DAYS
      .filter((day) => routine.daysOfWeek?.includes(day.value))
      .map((day) => day.label)
    return labels.length > 0 ? `매주 ${labels.join(', ')}` : '요일 미설정'
  }
  if (routine.repeatType === 'MONTHLY') {
    return routine.daysOfMonth?.length > 0
      ? `매월 ${[...routine.daysOfMonth].sort((a, b) => a - b).join(', ')}일`
      : '날짜 미설정'
  }
  if (routine.repeatType === 'MONTHLY_WEEKDAY') {
    const ordinal = MONTHLY_ORDINALS.find((item) => item.value === routine.monthlyWeekOrdinal)?.label
    const day = WEEK_DAYS.find((item) => item.value === routine.monthlyWeekDay)?.label
    return ordinal && day ? `매월 ${ordinal} ${day}요일` : '월간 요일 미설정'
  }
  return '-'
}

function formatTimeRange(routine) {
  const start = routine.routineStartTime || routine.createTime
  if (!start) return '하루 안'
  return `${start.slice(0, 5)}${routine.routineEndTime ? `~${routine.routineEndTime.slice(0, 5)}` : ''}`
}

function toggleNumber(list, value) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

function ActiveHoursDialog({ startHour, endHour, onClose, onSaved }) {
  const startId = useId()
  const endId = useId()
  const [start, setStart] = useState(startHour)
  const [end, setEnd] = useState(endHour)
  const [confirmWrap, setConfirmWrap] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const savingRef = useRef(false)

  const isWrap = start > end
  const dirty = start !== startHour || end !== endHour
  const sameHour = start === end

  const handleClose = () => {
    if (savingRef.current) return
    onClose()
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (savingRef.current || !dirty || sameHour) return
    if (isWrap && !confirmWrap) {
      setConfirmWrap(true)
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(null)
    try {
      await saveUserSettings({ routineStartHour: start, routineEndHour: end })
      onSaved()
    } catch (err) {
      setError(err?.userMessage || getApiErrorMessage(err, '활동 시간을 저장하지 못했어요.'))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog
      variant="pixel"
      title="활동 시간"
      onClose={handleClose}
      closeOnBackdrop={!saving}
      className="w-full max-w-sm"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <p className="text-[0.84375rem] leading-relaxed text-sub">
          AI 시간 배정과 지금 할 일 추천이 이 시간대를 기준으로 동작해요.
        </p>

        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2.5">
          <div className="min-w-0">
            <label htmlFor={startId} className="block text-xs font-bold text-sub mb-1">시작</label>
            <select
              id={startId}
              value={start}
              disabled={saving}
              onChange={(e) => {
                setStart(Number(e.target.value))
                setConfirmWrap(false)
                setError(null)
              }}
              className="px-field font-dungeon"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{pad2(h)}:00</option>
              ))}
            </select>
          </div>
          <span className="pb-2.5 font-dungeon text-sm text-sub">~</span>
          <div className="min-w-0">
            <label htmlFor={endId} className="block text-xs font-bold text-sub mb-1">종료</label>
            <select
              id={endId}
              value={end}
              disabled={saving}
              onChange={(e) => {
                setEnd(Number(e.target.value))
                setConfirmWrap(false)
                setError(null)
              }}
              className="px-field font-dungeon"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{pad2(h)}:00</option>
              ))}
            </select>
          </div>
        </div>

        {sameHour && (
          <p role="alert" className="px-field-err">시작과 종료 시각은 서로 달라야 해요.</p>
        )}

        {confirmWrap && (
          <div className="px-dots pt-3 space-y-1">
            <p className="text-xs font-bold text-dark">
              {start}시부터 다음날 새벽 {end}시까지로 설정돼요.
            </p>
            <p className="text-xs text-sub">
              AI 시간 배정과 추천이 이 기준으로 동작해요. 저장을 한 번 더 누르면 확정돼요.
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="px-field-err">{error}</p>
        )}

        <div className="px-dlg-foot">
          <span className="flex-1" />
          <button
            type="submit"
            disabled={!dirty || sameHour || saving}
            className="px-btn"
          >
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function RoutineFormModal({
  editingRoutine,
  activeEndHour,
  accountKey,
  onClose,
  onSaved,
  onDeleted,
  showToast,
}) {
  const nameId = useId()
  const descriptionId = useId()
  const startDateId = useId()
  const endDateId = useId()
  const startTimeListId = useId()
  const endTimeListId = useId()
  const nameRef = useRef(null)

  const initialForm = useMemo(
    () => (editingRoutine ? formFromRoutine(editingRoutine) : emptyForm()),
    [editingRoutine],
  )
  const [form, setForm] = useState(initialForm)
  const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [pendingCategoryChange, setPendingCategoryChange] = useState(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const dirty = useMemo(() => {
    if (!editingRoutine) {
      return Boolean(form.name.trim() || form.description.trim())
    }
    return JSON.stringify(form) !== JSON.stringify(initialForm)
  }, [editingRoutine, form, initialForm])

  const handleRestore = useCallback((draft) => {
    if (!draft || typeof draft !== 'object') return
    setForm((prev) => ({ ...prev, ...draft }))
  }, [])

  const handleDiscard = useCallback(() => {
    setForm(initialForm)
    setFieldErrors({})
  }, [initialForm])

  const draftGuard = useDraftGuard({
    accountKey,
    formKey: editingRoutine ? `routine:edit:${editingRoutine.routineId}` : 'routine:new',
    values: form,
    dirty,
    onRestore: handleRestore,
    onDiscard: handleDiscard,
    onClose,
  })

  const clearError = (key) => {
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const buildPayload = () => ({
    name: form.name.trim(),
    description: form.description.trim() || null,
    category: form.category,
    enabled: form.enabled,
    repeatType: form.repeatType,
    daysOfWeek: form.repeatType === 'WEEKLY' ? form.daysOfWeek : [],
    daysOfMonth: form.repeatType === 'MONTHLY' ? form.daysOfMonth : [],
    monthlyWeekOrdinal: form.repeatType === 'MONTHLY_WEEKDAY' ? form.monthlyWeekOrdinal : null,
    monthlyWeekDay: form.repeatType === 'MONTHLY_WEEKDAY' ? form.monthlyWeekDay : null,
    runOnLastDayIfMissing: form.repeatType === 'MONTHLY' ? form.runOnLastDayIfMissing : false,
    createTime: form.hasStartTime ? form.startTime : null,
    routineStartTime: form.hasStartTime ? form.startTime : null,
    routineEndTime: form.hasStartTime && form.hasEndTime ? form.endTime : null,
    startDate: form.startDate,
    endDate: form.endDate || null,
  })

  const persistRoutine = async (applyCategoryToPast) => {
    setSaving(true)
    try {
      if (editingRoutine) {
        await api.patch(`/routines/${editingRoutine.routineId}`, { ...buildPayload(), applyCategoryToPast })
      } else {
        await api.post('/routines', buildPayload())
      }
      draftGuard.clearSavedDraft()
      onSaved()
    } catch (err) {
      showToast(getApiErrorMessage(err, '루틴을 저장하지 못했어요.'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving || deleting) return
    const nextErrors = {}
    if (!form.name.trim()) nextErrors.name = '루틴명을 적어 주세요.'
    if (!form.category) nextErrors.category = '카테고리를 골라 주세요.'
    if (form.hasStartTime && form.hasEndTime && form.endTime <= form.startTime) {
      nextErrors.time = '마감 시각은 시작 시각 이후로 설정해 주세요.'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }
    setFieldErrors({})

    if (editingRoutine) {
      // 미분류(null) 루틴은 과거 태스크가 레거시 ROUTINE 라벨이라 확인 창에서도 '루틴'으로 보여준다(getCategory 폴백).
      const previous = editingRoutine.category ?? null
      if (previous !== form.category) {
        setPendingCategoryChange({ from: previous, to: form.category })
        return
      }
    }
    await persistRoutine(false)
  }

  const answerCategoryChange = (applyCategoryToPast) => {
    setPendingCategoryChange(null)
    persistRoutine(applyCategoryToPast)
  }

  const handleConfirmDelete = async () => {
    if (!editingRoutine || deleting) return
    setDeleting(true)
    try {
      await api.delete(`/routines/${editingRoutine.routineId}`)
      draftGuard.clearSavedDraft()
      setConfirmingDelete(false)
      onDeleted()
    } catch (err) {
      setConfirmingDelete(false)
      showToast(getApiErrorMessage(err, '루틴을 삭제하지 못했어요.'), 'error')
    } finally {
      setDeleting(false)
    }
  }

  const endHourText = `${pad2(activeEndHour)}:00`
  const selectedCategoryLabel = form.category ? getCategory(form.category).label : '선택 안 함'
  const isCustomStart = Boolean(form.startTime && !HALF_HOUR_OPTIONS.includes(form.startTime))
  const isCustomEnd = Boolean(form.endTime && !HALF_HOUR_OPTIONS.includes(form.endTime))

  return (
    <>
      <Dialog
        variant="pixel"
        title={editingRoutine ? '루틴 수정' : '새 루틴'}
        onClose={draftGuard.requestClose}
        closeOnBackdrop={!saving && !deleting}
        initialFocusRef={nameRef}
        className="w-full max-w-[720px]"
      >
        <form onSubmit={handleSubmit} noValidate>
          {draftGuard.restored && <DraftRestoredStrip onDiscard={draftGuard.discardDraft} />}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* 왼쪽: 이름 · 메모 · 카테고리 */}
            <div className="space-y-4">
              <div>
                <label htmlFor={nameId} className="block text-xs font-bold text-sub mb-1">루틴명</label>
                <input
                  id={nameId}
                  ref={nameRef}
                  type="text"
                  value={form.name}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                    clearError('name')
                  }}
                  maxLength={200}
                  placeholder="예: 아침 스트레칭"
                  aria-invalid={fieldErrors.name ? 'true' : undefined}
                  className="px-field"
                />
                {fieldErrors.name && <p role="alert" className="px-field-err">{fieldErrors.name}</p>}
              </div>

              <div>
                <label htmlFor={descriptionId} className="block text-xs font-bold text-sub mb-1">메모 (선택)</label>
                <textarea
                  id={descriptionId}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  rows={3}
                  maxLength={1000}
                  placeholder="같이 기억할 내용이 있다면 적어 주세요."
                  className="px-field px-field-area"
                />
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <span className="text-xs font-bold text-sub">카테고리</span>
                  <span className="text-xs font-bold text-dark">{selectedCategoryLabel}</span>
                </div>
                <div role="group" aria-label="카테고리" className="px-cats">
                  {TASK_CATEGORIES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, category: c.value }))
                        clearError('category')
                      }}
                      aria-label={c.label}
                      title={c.label}
                      aria-pressed={form.category === c.value}
                      className="px-cat-btn px-hit"
                    >
                      <PixelIcon name={c.icon} cat={c.icon} size={24} />
                    </button>
                  ))}
                </div>
                {fieldErrors.category && <p role="alert" className="px-field-err">{fieldErrors.category}</p>}
              </div>
            </div>

            {/* 오른쪽: 반복 · 시각 · 기간 */}
            <div className="space-y-4">
              <div>
                <span className="block text-xs font-bold text-sub mb-1.5">반복</span>
                <div role="group" aria-label="반복 주기" className="px-strip w-full">
                  {REPEAT_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, repeatType: tab.id }))}
                      aria-pressed={form.repeatType === tab.id}
                      className="px-tab px-hit flex-1 whitespace-nowrap"
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {form.repeatType === 'WEEKLY' && (
                  <div className="mt-2.5 grid grid-cols-7 gap-1" role="group" aria-label="반복 요일">
                    {WEEK_DAYS.map((day) => (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, daysOfWeek: toggleNumber(prev.daysOfWeek, day.value) }))}
                        aria-pressed={form.daysOfWeek.includes(day.value)}
                        className="px-cell px-hit"
                      >
                        {day.label}
                      </button>
                    ))}
                  </div>
                )}

                {form.repeatType === 'MONTHLY' && (
                  <div className="mt-2.5 space-y-2.5">
                    <div className="grid grid-cols-7 gap-1" role="group" aria-label="반복 날짜">
                      {MONTH_DAYS.map((day) => (
                        <button
                          key={day}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, daysOfMonth: toggleNumber(prev.daysOfMonth, day) }))}
                          aria-pressed={form.daysOfMonth.includes(day)}
                          className="px-cell !min-h-8 font-dungeon text-xs"
                        >
                          {day}
                        </button>
                      ))}
                    </div>
                    <div className="inline-flex min-h-[36px] items-center gap-2.5">
                      <PixelCheckbox
                        checked={form.runOnLastDayIfMissing}
                        label="없는 날짜는 말일에 실행"
                        onChange={(checked) => setForm((prev) => ({ ...prev, runOnLastDayIfMissing: checked }))}
                      />
                      <span className="text-xs font-semibold text-dark">없는 날짜는 말일에 실행</span>
                    </div>
                  </div>
                )}

                {form.repeatType === 'MONTHLY_WEEKDAY' && (
                  <div className="mt-2.5 space-y-2.5">
                    <div>
                      <span className="block text-xs text-sub mb-1">몇째 주</span>
                      <div className="grid grid-cols-5 gap-1" role="group" aria-label="몇째 주">
                        {MONTHLY_ORDINALS.map((ordinal) => (
                          <button
                            key={ordinal.value}
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, monthlyWeekOrdinal: ordinal.value }))}
                            aria-pressed={form.monthlyWeekOrdinal === ordinal.value}
                            className="px-cell px-hit text-xs"
                          >
                            {ordinal.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span className="block text-xs text-sub mb-1">요일</span>
                      <div className="grid grid-cols-7 gap-1" role="group" aria-label="요일">
                        {WEEK_DAYS.map((day) => (
                          <button
                            key={day.value}
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, monthlyWeekDay: day.value }))}
                            aria-pressed={form.monthlyWeekDay === day.value}
                            className="px-cell px-hit"
                          >
                            {day.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-sub">
                      선택한 주차의 요일이 없는 달에는 태스크를 만들지 않아요.
                    </p>
                  </div>
                )}
              </div>

              <div className="px-dots pt-3 space-y-2.5">
                <span className="block text-xs font-bold text-sub">시각</span>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="min-w-0 space-y-1.5">
                    <div className="inline-flex min-h-[32px] items-center gap-2">
                      <PixelCheckbox
                        checked={form.hasStartTime}
                        label="시작 시각 지정"
                        onChange={(checked) => {
                          setForm((prev) => ({
                            ...prev,
                            hasStartTime: checked,
                            hasEndTime: checked ? prev.hasEndTime : false,
                          }))
                          clearError('time')
                        }}
                      />
                      <span className="text-xs font-bold text-dark">시작</span>
                    </div>
                    <input
                      type="time"
                      list={startTimeListId}
                      aria-label="시작 시각"
                      disabled={!form.hasStartTime}
                      value={form.startTime}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, startTime: e.target.value }))
                        clearError('time')
                      }}
                      className="px-field font-dungeon"
                    />
                    <datalist id={startTimeListId}>
                      {isCustomStart && <option value={form.startTime} />}
                      {HALF_HOUR_OPTIONS.map((slot) => <option key={slot} value={slot} />)}
                    </datalist>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <div className="inline-flex min-h-[32px] items-center gap-2">
                      <PixelCheckbox
                        checked={form.hasEndTime}
                        disabled={!form.hasStartTime}
                        label="마감 시각 지정"
                        onChange={(checked) => {
                          setForm((prev) => ({ ...prev, hasEndTime: checked }))
                          clearError('time')
                        }}
                      />
                      <span className={`text-xs font-bold ${form.hasStartTime ? 'text-dark' : 'text-sub'}`}>마감</span>
                    </div>
                    <input
                      type="time"
                      list={endTimeListId}
                      aria-label="마감 시각"
                      disabled={!form.hasStartTime || !form.hasEndTime}
                      value={form.endTime}
                      aria-invalid={fieldErrors.time ? 'true' : undefined}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, endTime: e.target.value }))
                        clearError('time')
                      }}
                      className="px-field font-dungeon"
                    />
                    <datalist id={endTimeListId}>
                      {isCustomEnd && <option value={form.endTime} />}
                      {HALF_HOUR_OPTIONS.map((slot) => <option key={slot} value={slot} />)}
                    </datalist>
                  </div>
                </div>

                {fieldErrors.time ? (
                  <p role="alert" className="px-field-err">{fieldErrors.time}</p>
                ) : (
                  <p className="px-field-help">
                    {!form.hasStartTime
                      ? `오늘 안에 완료 · 일과 끝나는 시각(${endHourText}) 마감`
                      : !form.hasEndTime
                        ? `마감 시각 없음 · 일과 끝나는 시각(${endHourText}) 마감`
                        : '지정한 시작·마감 시각으로 태스크를 만들어요.'}
                  </p>
                )}
              </div>

              <div className="px-dots pt-3">
                <span className="block text-xs font-bold text-sub mb-1.5">기간</span>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label htmlFor={startDateId} className="block text-xs text-sub mb-1">시작일</label>
                    <input
                      id={startDateId}
                      type="date"
                      value={form.startDate}
                      onChange={(e) => setForm((prev) => ({ ...prev, startDate: e.target.value }))}
                      className="px-field font-dungeon"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor={endDateId} className="text-xs text-sub">
                        종료일 {!form.endDate && <span className="text-sub">· 끝없이</span>}
                      </label>
                      {form.endDate && (
                        <button
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, endDate: '' }))}
                          aria-label="종료일 지우기"
                          className="px-tbtn !min-h-0 !py-0 text-xs text-sub"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <input
                      id={endDateId}
                      type="date"
                      value={form.endDate}
                      onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
                      className="px-field font-dungeon"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="px-dlg-foot">
            {editingRoutine ? (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                disabled={saving || deleting}
                className="px-tbtn px-tbtn-danger"
              >
                삭제
              </button>
            ) : (!form.name.trim() || !form.category) ? (
              <p className="text-xs text-sub">루틴명과 카테고리를 입력해 주세요.</p>
            ) : null}
            <span className="flex-1" />
            <button
              type="submit"
              disabled={!form.name.trim() || !form.category || saving || deleting}
              className="px-btn"
            >
              {saving ? '저장 중...' : editingRoutine ? '저장' : '루틴 만들기'}
            </button>
          </div>
        </form>
      </Dialog>

      {pendingCategoryChange && (
        <Dialog
          variant="pixel"
          showClose={false}
          title="카테고리 변경"
          onClose={() => setPendingCategoryChange(null)}
          className="w-full max-w-sm"
        >
          <p className="text-[0.9375rem] leading-relaxed text-dark">
            이전에 실행했던 루틴의 카테고리도 수정할까요?
          </p>
          <p className="mt-2 font-galmuri text-sm font-bold text-dark">
            {getCategory(pendingCategoryChange.from ?? 'ROUTINE').label} → {getCategory(pendingCategoryChange.to).label}
          </p>
          <div className="px-dlg-foot">
            <button
              type="button"
              onClick={() => answerCategoryChange(false)}
              className="px-btn-sec flex-1"
            >
              아니오
            </button>
            <button
              type="button"
              onClick={() => answerCategoryChange(true)}
              className="px-btn flex-1"
            >
              예
            </button>
          </div>
        </Dialog>
      )}

      {confirmingDelete && (
        <ConfirmDialog
          title="루틴 삭제"
          body="이 루틴을 삭제할까요? 이미 생성된 태스크는 남아 있어요."
          confirmLabel={deleting ? '삭제 중...' : '삭제'}
          cancelLabel="취소"
          danger
          confirmDisabled={deleting}
          cancelDisabled={deleting}
          closeOnBackdrop={!deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => !deleting && setConfirmingDelete(false)}
        />
      )}

      {draftGuard.confirmingClose && <ConfirmDialog {...draftGuard.guardDialogProps} />}
    </>
  )
}

function RoutineRow({ routine, onToggle, onEdit, dimmed = false }) {
  const category = getCategory(routine.category ?? 'ROUTINE')
  const metaParts = [
    category.label,
    formatRule(routine),
    formatTimeRange(routine),
    routine.endDate ? `~${formatDate(routine.endDate)}` : null,
  ].filter(Boolean)

  return (
    <div
      className={`flex flex-wrap sm:flex-nowrap items-center gap-3 py-3.5 px-1 border-b-2 border-dotted border-[color:var(--px-dot)] ${
        dimmed ? 'opacity-70' : ''
      }`}
    >
      <span className="flex-none">
        <PixelIcon name={category.icon} cat={category.icon} size={24} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-galmuri text-[0.9375rem] font-bold text-dark">{routine.name}</p>
        <p className="mt-0.5 truncate text-xs text-sub">{metaParts.join(' · ')}</p>
      </div>
      {routine.nextRunAt && routine.enabled && (
        <span className="font-dungeon text-xs text-dark whitespace-nowrap">
          다음 {formatDateTime(routine.nextRunAt)}
        </span>
      )}
      <div className="flex items-center gap-3 flex-none ml-auto sm:ml-0">
        <PixelSwitch
          checked={Boolean(routine.enabled)}
          onChange={() => onToggle(routine)}
          label={`${routine.name} 켜기/끄기`}
        />
        <button
          type="button"
          onClick={() => onEdit(routine)}
          aria-label={`${routine.name} 수정`}
          className="px-tbtn text-sm"
        >
          수정
        </button>
      </div>
    </div>
  )
}

export default function RoutinePage() {
  const auth = useAuth()
  const toast = useToast()
  const [routines, setRoutines] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [modalMode, setModalMode] = useState(null) // null | { type: 'new' } | { type: 'edit', routine }
  const [showDisabled, setShowDisabled] = useState(false)
  const [showActiveHours, setShowActiveHours] = useState(false)
  const [activeHours, setActiveHours] = useState(() => {
    const s = getUserSettings()
    return { start: s.routineStartHour, end: s.routineEndHour }
  })
  const [guard] = useState(createMutationGuard)

  const showToast = useCallback((message, type = 'error') => {
    if (toast?.showToast) toast.showToast(message, type)
    else notifyToast(message, type)
  }, [toast])

  useEffect(() => subscribeUserSettings((next) => {
    setActiveHours({ start: next.routineStartHour, end: next.routineEndHour })
  }), [])

  const fetchRoutines = useCallback(() => {
    api.get('/routines')
      .then((res) => {
        setRoutines(Array.isArray(res.data) ? res.data : [])
        setLoadFailed(false)
      })
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false))
  }, [])

  const retryLoad = () => {
    setLoading(true)
    fetchRoutines()
  }

  useEffect(() => { fetchRoutines() }, [fetchRoutines])

  // 모달 편집 상태는 목록과 따로라 자동 갱신이 덮지 않는다. 실패하면 있던 목록을 그대로 둔다.
  const refreshQuietly = useCallback(() => {
    const token = guard.begin()
    return api.get('/routines', { silent: true })
      .then((res) => {
        if (!guard.isStale(token) && Array.isArray(res.data)) setRoutines(res.data)
      })
      .catch(() => {})
  }, [guard])
  useLiveRefresh(refreshQuietly)

  const activeRoutines = useMemo(() => routines.filter((r) => r.enabled), [routines])
  const disabledRoutines = useMemo(() => routines.filter((r) => !r.enabled), [routines])

  const toggleEnabled = async (routine) => {
    guard.bump()
    try {
      await api.patch(`/routines/${routine.routineId}/enabled`, { enabled: !routine.enabled })
      fetchRoutines()
    } catch (err) {
      showToast(getApiErrorMessage(err, '루틴 상태를 바꾸지 못했어요.'), 'error')
    } finally {
      guard.bump()
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="sr-only">루틴</h1>

      {/* E1: 활동 시간 한 줄 (궤도선 없음) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-dotted border-[color:var(--px-dot)]">
        <p className="flex items-center gap-2 text-sm text-dark">
          <span className="font-galmuri font-bold text-sub">활동 시간</span>
          <span className="font-dungeon text-base text-dark">
            {pad2(activeHours.start)}:00 ~ {pad2(activeHours.end)}:00
          </span>
        </p>
        <button
          type="button"
          onClick={() => setShowActiveHours(true)}
          className="px-tbtn text-sm"
        >
          변경
        </button>
      </div>

      {/* 머리줄: 루틴 N + 새 루틴 버튼 */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="font-galmuri text-base font-bold text-dark">루틴</h2>
          <span className="font-dungeon text-base text-sub">{routines.length}</span>
        </div>
        <button
          type="button"
          onClick={() => setModalMode({ type: 'new' })}
          className="px-btn"
        >
          + 새 루틴
        </button>
      </div>

      {/* 목록 */}
      {loading ? (
        <div className="py-12 text-center text-sm font-bold text-sub">불러오는 중...</div>
      ) : loadFailed && routines.length === 0 ? (
        <div role="status" className="py-12 text-center space-y-2">
          <p className="font-galmuri font-bold text-dark">루틴을 불러오지 못했어요.</p>
          <button type="button" onClick={retryLoad} className="px-tbtn">
            다시 시도
          </button>
        </div>
      ) : routines.length === 0 ? (
        <div className="py-12 text-center">
          <p className="font-galmuri font-bold text-dark">등록된 루틴이 없어요.</p>
        </div>
      ) : (
        <div>
          {activeRoutines.length > 0 ? (
            <div className="border-t-2 border-dotted border-[color:var(--px-dot)]">
              {activeRoutines.map((routine) => (
                <RoutineRow
                  key={routine.routineId}
                  routine={routine}
                  onToggle={toggleEnabled}
                  onEdit={(target) => setModalMode({ type: 'edit', routine: target })}
                />
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-sub">켜진 루틴이 없어요.</p>
          )}

          {disabledRoutines.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowDisabled((prev) => !prev)}
                aria-expanded={showDisabled}
                className="flex min-h-[44px] w-full items-center gap-2 py-2 text-left font-galmuri text-sm font-bold text-sub hover:text-dark"
              >
                <PixelMark
                  name="chevron"
                  size={12}
                  className={showDisabled ? '' : '-rotate-90'}
                />
                <span>꺼진 루틴 {disabledRoutines.length}개</span>
              </button>
              {showDisabled && (
                <div className="border-t-2 border-dotted border-[color:var(--px-dot)]">
                  {disabledRoutines.map((routine) => (
                    <RoutineRow
                      key={routine.routineId}
                      routine={routine}
                      dimmed
                      onToggle={toggleEnabled}
                      onEdit={(target) => setModalMode({ type: 'edit', routine: target })}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showActiveHours && (
        <ActiveHoursDialog
          startHour={activeHours.start}
          endHour={activeHours.end}
          onClose={() => setShowActiveHours(false)}
          onSaved={() => {
            setShowActiveHours(false)
            showToast('활동 시간을 저장했어요.', 'success')
          }}
        />
      )}

      {modalMode && (
        <RoutineFormModal
          key={modalMode.type === 'edit' ? `edit-${modalMode.routine.routineId}` : 'new'}
          editingRoutine={modalMode.type === 'edit' ? modalMode.routine : null}
          activeEndHour={activeHours.end}
          accountKey={auth?.user?.email}
          onClose={() => setModalMode(null)}
          onSaved={() => {
            guard.bump()
            setModalMode(null)
            fetchRoutines()
          }}
          onDeleted={() => {
            guard.bump()
            setModalMode(null)
            fetchRoutines()
          }}
          showToast={showToast}
        />
      )}
    </div>
  )
}
