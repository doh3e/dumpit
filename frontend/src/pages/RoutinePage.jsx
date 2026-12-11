import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import api, { getApiErrorMessage } from '../services/api'
import useLiveRefresh, { createMutationGuard } from '../hooks/useLiveRefresh'
import { parseDate, toLocalDateString } from '../utils/dates'
import Dialog from '../components/Dialog'
import { TASK_CATEGORIES, getCategory } from '../constants/categories'
import { iconProps } from '../assets/icons'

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

function toggleNumber(list, value) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

export default function RoutinePage() {
  const nameId = useId()
  const descriptionId = useId()
  const startDateId = useId()
  const endDateId = useId()
  const [routines, setRoutines] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [pendingCategoryChange, setPendingCategoryChange] = useState(null)
  const [guard] = useState(createMutationGuard)

  const sortedRoutines = useMemo(
    () => [...routines].sort((a, b) => Number(b.enabled) - Number(a.enabled)),
    [routines]
  )

  const fetchRoutines = () => {
    api.get('/routines')
      .then((res) => { setRoutines(res.data); setLoadFailed(false) })
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false))
  }

  const retryLoad = () => {
    setLoading(true)
    fetchRoutines()
  }

  useEffect(() => { fetchRoutines() }, [])

  // 폼(form·editingId)은 목록과 따로라 갱신이 덮지 않는다. 실패하면 있던 목록을 그대로 둔다.
  const refreshQuietly = useCallback(() => {
    const token = guard.begin()
    return api.get('/routines', { silent: true })
      .then((res) => { if (!guard.isStale(token)) setRoutines(res.data) })
      .catch(() => {})
  }, [guard])
  useLiveRefresh(refreshQuietly)

  const resetForm = () => {
    setEditingId(null)
    setForm(emptyForm())
    setError(null)
  }

  const editRoutine = (routine) => {
    setEditingId(routine.routineId)
    setForm({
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
    })
    setError(null)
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
    setError(null)
    guard.bump()

    try {
      if (editingId) await api.patch(`/routines/${editingId}`, { ...buildPayload(), applyCategoryToPast })
      else await api.post('/routines', buildPayload())
      resetForm()
      fetchRoutines()
    } catch (err) {
      setError(getApiErrorMessage(err, '루틴을 저장하지 못했어요.'))
    } finally {
      guard.bump()
      setSaving(false)
    }
  }

  const saveRoutine = async (event) => {
    event.preventDefault()
    if (!form.name.trim() || saving) return
    if (!form.category) {
      setError('카테고리를 골라주세요.')
      return
    }
    if (form.hasStartTime && form.hasEndTime && form.endTime <= form.startTime) {
      setError('종료 시간은 시작 시간 이후로 설정해주세요.')
      return
    }

    if (editingId) {
      // 미분류(null) 루틴은 과거 태스크가 레거시 ROUTINE 라벨이라 확인 창에서도 '루틴'으로 보여준다(getCategory 폴백).
      const previous = routines.find((r) => r.routineId === editingId)?.category ?? null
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

  const toggleEnabled = async (routine) => {
    guard.bump()
    try {
      await api.patch(`/routines/${routine.routineId}/enabled`, { enabled: !routine.enabled })
      fetchRoutines()
    } catch (err) {
      setError(getApiErrorMessage(err, '루틴 상태를 바꾸지 못했어요.'))
    } finally {
      guard.bump()
    }
  }

  const deleteRoutine = async (routine) => {
    if (!window.confirm('이 루틴을 삭제할까요? 이미 생성된 태스크는 남아 있어요.')) return
    guard.bump()
    try {
      await api.delete(`/routines/${routine.routineId}`)
      if (editingId === routine.routineId) resetForm()
      fetchRoutines()
    } catch (err) {
      setError(getApiErrorMessage(err, '루틴을 삭제하지 못했어요.'))
    } finally {
      guard.bump()
    }
  }

  const monthDays = Array.from({ length: 31 }, (_, index) => index + 1)

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-refined-heading">루틴</h1>
          <p className="mt-2 text-sm font-semibold text-sub">
            정해둔 날짜나 요일에 루틴명과 같은 태스크를 자동으로 만들어요.
          </p>
        </div>
        <div className="surface-refined px-5 py-3">
          <p className="text-xs font-bold text-sub">활성 루틴</p>
          <p className="text-xl font-black text-primary">
            {routines.filter((routine) => routine.enabled).length}
          </p>
        </div>
      </div>

      {error && (
        <div className="surface-refined tone-overdue p-3">
          <p className="text-sm font-bold text-primary">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,0.9fr)_minmax(22rem,0.7fr)] gap-6">
        <section className="surface-refined p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="font-galmuri font-bold text-base text-dark">루틴 목록</h3>
            <button type="button" onClick={resetForm} className="btn-refined text-xs">
              새 루틴
            </button>
          </div>

          {loading ? (
            <div className="py-12 text-center font-bold text-sub">불러오는 중...</div>
          ) : loadFailed && sortedRoutines.length === 0 ? (
            <div role="status" className="py-12 text-center">
              <p className="font-extrabold text-dark">루틴을 불러오지 못했어요.</p>
              <button type="button" onClick={retryLoad} className="btn-refined btn-refined-text mt-2 text-xs">
                다시 시도
              </button>
            </div>
          ) : sortedRoutines.length === 0 ? (
            <div className="py-12 text-center">
              <p className="font-extrabold text-dark">아직 루틴이 없어요</p>
              <p className="mt-2 text-xs font-semibold text-sub">반복되는 일을 하나 등록해보세요.</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[34rem] overflow-y-auto pr-1">
              {sortedRoutines.map((routine) => (
                <div
                  key={routine.routineId}
                  className={`surface-refined border p-3 ${
                    routine.enabled ? 'border-line bg-card' : 'border-line bg-card opacity-70'
                  }`}
                >
                  <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
                    <button type="button" onClick={() => editRoutine(routine)} className="btn-refined btn-refined-text !block w-full min-w-0 flex-1 !p-0 text-left sm:w-auto">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`rounded-full border px-2 py-0.5 text-[0.625rem] font-black ${
                          routine.enabled ? 'bg-primary-soft text-on-primary-soft border-transparent' : 'bg-accent text-dark border-line'
                        }`}>
                          {routine.enabled ? 'ON' : 'OFF'}
                        </span>
                        {routine.category && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[0.625rem] font-black text-sub">
                            <img {...iconProps(getCategory(routine.category).icon, 12)} alt="" className="w-3 h-3 object-contain" />
                            {getCategory(routine.category).label}
                          </span>
                        )}
                        <span className="text-[0.625rem] font-black text-sub">{formatRule(routine)}</span>
                        <span className="text-[0.625rem] font-black text-sub">
                          {routine.routineStartTime || routine.createTime
                            ? `${(routine.routineStartTime || routine.createTime).slice(0, 5)}${routine.routineEndTime ? `-${routine.routineEndTime.slice(0, 5)}` : ''}`
                            : '하루 안'}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-black text-dark">{routine.name}</p>
                      <p className="mt-1 text-[0.625rem] font-semibold text-sub">
                        {formatDate(routine.startDate)} 시작
                        {routine.endDate && ` · ${formatDate(routine.endDate)} 종료`}
                        {routine.lastGeneratedDate && ` · 마지막 생성 ${formatDate(routine.lastGeneratedDate)}`}
                        {routine.nextRunAt && ` · 다음 ${formatDateTime(routine.nextRunAt)}`}
                      </p>
                    </button>
                    <div className="flex w-full shrink-0 flex-wrap gap-1 sm:w-auto">
                      <button
                        type="button"
                        onClick={() => toggleEnabled(routine)}
                        aria-pressed={routine.enabled}
                        className={`btn-refined flex-1 !px-2 text-xs sm:flex-none ${routine.enabled ? 'btn-refined-selected' : ''}`}
                      >
                        {routine.enabled ? '끄기' : '켜기'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRoutine(routine)}
                        className="btn-refined btn-refined-danger flex-1 !px-2 text-xs sm:flex-none"
                      >
                        삭제
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <form onSubmit={saveRoutine} className="surface-refined space-y-4 p-5">
          <div>
            <p className="text-[0.625rem] font-bold text-sub">{editingId ? '편집 중' : '새 루틴'}</p>
            <h3 className="mt-1 font-galmuri font-bold text-base text-dark">루틴 설정</h3>
          </div>

          <div>
            <label htmlFor={nameId} className="block text-xs font-bold text-sub mb-1">루틴명 *</label>
            <input
              id={nameId}
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              maxLength={200}
              placeholder="예: 아침 스트레칭"
              className="input-refined font-bold"
            />
          </div>

          <div>
            <label htmlFor={descriptionId} className="block text-xs font-bold text-sub mb-1">메모</label>
            <textarea
              id={descriptionId}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              rows={3}
              maxLength={1000}
              className="input-refined resize-none font-semibold"
            />
          </div>

          <div>
            <span className="block text-xs font-bold text-sub mb-1">카테고리 *</span>
            <div className="flex flex-wrap gap-1.5">
              {TASK_CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, category: c.value }))}
                  aria-pressed={form.category === c.value}
                  className={`btn-refined !rounded-full !px-3 text-xs ${form.category === c.value ? 'btn-refined-selected' : ''}`}
                >
                  <span className="inline-flex items-center gap-1">
                    <img {...iconProps(c.icon, 14)} alt="" className="w-3.5 h-3.5 object-contain" />
                    {c.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <label className="flex min-h-[max(44px,2.75rem)] items-center gap-2 px-2 text-sm font-extrabold text-dark">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="h-4 w-4 accent-primary"
            />
            루틴 켜기
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {['DAILY', 'WEEKLY', 'MONTHLY', 'MONTHLY_WEEKDAY'].map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, repeatType: type }))}
                aria-pressed={form.repeatType === type}
                className={`btn-refined w-full !px-2 text-xs ${
                  form.repeatType === type ? 'btn-refined-selected' : ''
                }`}
              >
                {type === 'DAILY' ? '매일' : type === 'WEEKLY' ? '요일' : type === 'MONTHLY' ? '날짜' : '주차'}
              </button>
            ))}
          </div>

          {form.repeatType === 'WEEKLY' && (
            <div className="flex flex-wrap gap-1.5">
              {WEEK_DAYS.map((day) => (
                <button
                  key={day.value}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, daysOfWeek: toggleNumber(prev.daysOfWeek, day.value) }))}
                  aria-pressed={form.daysOfWeek.includes(day.value)}
                  className={`btn-refined !h-11 !w-11 !rounded-full !p-0 text-xs ${
                    form.daysOfWeek.includes(day.value) ? 'btn-refined-selected' : ''
                  }`}
                >
                  {day.label}
                </button>
              ))}
            </div>
          )}

          {form.repeatType === 'MONTHLY' && (
            <div className="space-y-3">
              <div className="grid grid-cols-7 gap-1.5">
                {monthDays.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, daysOfMonth: toggleNumber(prev.daysOfMonth, day) }))}
                    aria-pressed={form.daysOfMonth.includes(day)}
                    className={`h-8 rounded border-2 text-xs font-black ${
                      form.daysOfMonth.includes(day) ? 'border-edge bg-primary text-on-accent' : 'border-line bg-accent text-dark'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
              <label className="surface-refined flex min-h-[max(44px,2.75rem)] items-start gap-2 border border-line px-3 py-2 text-xs font-extrabold text-dark">
                <input
                  type="checkbox"
                  checked={form.runOnLastDayIfMissing}
                  onChange={(e) => setForm((prev) => ({ ...prev, runOnLastDayIfMissing: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span>특정 달에 존재하지 않는 날짜는 해당 달의 마지막 일자에 실행하기</span>
              </label>
            </div>
          )}

          {form.repeatType === 'MONTHLY_WEEKDAY' && (
            <div className="space-y-3">
              <div>
                <span className="block text-xs font-bold text-sub mb-1">몇째 주</span>
                <div className="flex flex-wrap gap-1.5">
                  {MONTHLY_ORDINALS.map((ordinal) => (
                    <button
                      key={ordinal.value}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, monthlyWeekOrdinal: ordinal.value }))}
                      aria-pressed={form.monthlyWeekOrdinal === ordinal.value}
                      className={`btn-refined flex-1 basis-11 !px-1 text-xs ${
                        form.monthlyWeekOrdinal === ordinal.value ? 'btn-refined-selected' : ''
                      }`}
                    >
                      {ordinal.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="block text-xs font-bold text-sub mb-1">요일</span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEK_DAYS.map((day) => (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, monthlyWeekDay: day.value }))}
                      aria-pressed={form.monthlyWeekDay === day.value}
                      className={`btn-refined !h-11 !w-11 !rounded-full !p-0 text-xs ${
                        form.monthlyWeekDay === day.value ? 'btn-refined-selected' : ''
                      }`}
                    >
                      {day.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[0.6875rem] font-semibold text-sub">
                선택한 주차의 요일이 없는 달에는 태스크를 만들지 않아요.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 flex min-h-[max(44px,2.75rem)] items-center gap-2 px-2 text-xs font-bold text-sub">
                <input
                  type="checkbox"
                  checked={form.hasStartTime}
                  onChange={(e) => setForm((prev) => ({ ...prev, hasStartTime: e.target.checked, hasEndTime: e.target.checked ? prev.hasEndTime : false }))}
                  className="h-4 w-4 accent-primary"
                />
                시작 시간 지정
              </label>
              {form.hasStartTime ? (
                <div className="space-y-2">
                  <input
                    type="time"
                    aria-label="시작 시간"
                    value={form.startTime}
                    onChange={(e) => setForm((prev) => ({ ...prev, startTime: e.target.value }))}
                    className="input-refined font-bold"
                  />
                  <label className="flex min-h-[max(44px,2.75rem)] items-center gap-2 px-2 text-xs font-bold text-sub">
                    <input
                      type="checkbox"
                      checked={form.hasEndTime}
                      onChange={(e) => setForm((prev) => ({ ...prev, hasEndTime: e.target.checked }))}
                      className="h-4 w-4 accent-primary"
                    />
                    종료 시간도 지정
                  </label>
                  {form.hasEndTime ? (
                    <input
                      type="time"
                      aria-label="종료 시간"
                      value={form.endTime}
                      onChange={(e) => setForm((prev) => ({ ...prev, endTime: e.target.value }))}
                      className="input-refined font-bold"
                    />
                  ) : (
                    <div className="surface-refined border border-line px-3 py-2 text-xs font-extrabold text-sub">
                      종료 시간 없음 · 일과 끝나는 시각 마감
                    </div>
                  )}
                </div>
              ) : (
                <div className="surface-refined border border-line px-3 py-2 text-xs font-extrabold text-sub">
                  오늘 안에 완료 · 일과 끝나는 시각 마감
                </div>
              )}
            </div>
            <div>
              <label htmlFor={startDateId} className="block text-xs font-bold text-sub mb-1">시작일</label>
              <input
                id={startDateId}
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((prev) => ({ ...prev, startDate: e.target.value }))}
                className="input-refined font-bold"
              />
            </div>
          </div>

          <div>
            <label htmlFor={endDateId} className="block text-xs font-bold text-sub mb-1">종료일</label>
            <input
              id={endDateId}
              type="date"
              value={form.endDate}
              onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
              className="input-refined font-bold"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              disabled={!form.name.trim() || !form.category || saving}
              className="btn-refined btn-refined-primary flex-1 text-sm"
            >
              {saving ? '저장 중...' : editingId ? '수정' : '추가'}
            </button>
            {editingId && (
              <button type="button" onClick={resetForm} className="btn-refined text-sm">
                취소
              </button>
            )}
          </div>
        </form>
      </div>

      {pendingCategoryChange && (
        <Dialog
          onClose={() => setPendingCategoryChange(null)}
          title="카테고리 변경"
          variant="refined"
          className="w-full max-w-sm p-5"
        >
          <h2 className="page-refined-heading text-lg">카테고리 변경</h2>
          <p className="mt-3 text-sm font-semibold text-sub">
            이전에 실행했던 루틴의 카테고리도 수정할까요?
          </p>
          <p className="mt-1 text-sm font-black text-dark">
            {getCategory(pendingCategoryChange.from ?? 'ROUTINE').label} → {getCategory(pendingCategoryChange.to).label}
          </p>
          <div className="mt-5 flex gap-3">
            <button type="button" className="btn-refined flex-1 text-sm" onClick={() => answerCategoryChange(false)}>
              아니오
            </button>
            <button type="button" className="btn-refined btn-refined-primary flex-1 text-sm" onClick={() => answerCategoryChange(true)}>
              예
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
