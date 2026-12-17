import { useId } from 'react'

const HALF_HOUR_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, '0')
  const m = i % 2 === 0 ? '00' : '30'
  return `${h}:${m}`
})

function todayDateString() {
  const d = new Date()
  const pad = (v) => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function splitDateTime(value) {
  if (!value || typeof value !== 'string') return { date: '', time: '' }
  const idx = value.indexOf('T')
  if (idx === -1) return { date: value.slice(0, 10), time: '' }
  return { date: value.slice(0, 10), time: value.slice(idx + 1, idx + 6) }
}

/**
 * 도트 스위치 (설계 §4: 켜짐 = 본문색 채움, 빨강 금지).
 */
export function PixelSwitch({ checked, onChange, label, labelledBy, disabled = false, id, className = '' }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`px-switch px-hit ${className}`.trim()}
    >
      <i aria-hidden="true" />
    </button>
  )
}

/**
 * 20칸 중요도 막대 (5점 단위, 설계 §4·§9.1).
 * value는 0~100 숫자. 5의 배수가 아닌 기존 값은 가장 가까운 5점 단위로 반올림해 칸을 채우고,
 * 사용자가 직접 조작할 때만 onChange(0~100 5점 단위)를 호출한다.
 */
export function PixelMeter({
  value = 50,
  onChange,
  label,
  labelledBy,
  disabled = false,
  id,
  showLabels = true,
  className = '',
}) {
  const cells = 20
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  const filled = Math.max(0, Math.min(cells, Math.round(clamped / 5)))
  const displayValue = Math.round(clamped)

  const commit = (next) => {
    if (disabled) return
    const snapped = Math.max(0, Math.min(100, Math.round(next / 5) * 5))
    onChange?.(snapped)
  }

  const handleKeyDown = (e) => {
    if (disabled) return
    let next = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = Math.min(100, Math.floor(clamped / 5) * 5 + 5)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = Math.max(0, Math.ceil(clamped / 5) * 5 - 5)
    } else if (e.key === 'PageUp') {
      next = Math.min(100, Math.round(clamped / 5) * 5 + 20)
    } else if (e.key === 'PageDown') {
      next = Math.max(0, Math.round(clamped / 5) * 5 - 20)
    } else if (e.key === 'Home') {
      next = 0
    } else if (e.key === 'End') {
      next = 100
    }
    if (next !== null) {
      e.preventDefault()
      commit(next)
    }
  }

  const handlePointerPick = (e) => {
    if (disabled) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width > 0) {
      const ratio = (e.clientX - rect.left) / rect.width
      commit(Math.round(ratio * cells) * 5)
      return
    }
    const idx = e.target?.dataset?.cellIndex
    if (idx !== undefined) commit((Number(idx) + 1) * 5)
  }

  return (
    <div className={className}>
      <div
        id={id}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={displayValue}
        aria-valuetext={`${displayValue}점`}
        aria-disabled={disabled || undefined}
        onKeyDown={handleKeyDown}
        onClick={handlePointerPick}
        className={`px-meter ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`.trim()}
      >
        {Array.from({ length: cells }, (_, i) => {
          const isHandle = filled > 0 && i === filled - 1
          const isOn = i < filled && !isHandle
          return (
            <span
              key={i}
              aria-hidden="true"
              data-cell-index={i}
              data-on={isOn ? 'true' : undefined}
              data-handle={isHandle ? 'true' : undefined}
              className="px-meter-cell"
            />
          )
        })}
      </div>
      {showLabels && (
        <div className="px-meter-labels font-galmuri">
          <span>낮음</span>
          <span>보통</span>
          <span>높음</span>
        </div>
      )}
    </div>
  )
}

/**
 * 날짜·시각 분리 2칸 (설계 §4·§9.1).
 * 시각 칸은 30분 간격 목록(datalist)과 직접 분 입력을 모두 지원하며,
 * 30분 단위가 아닌 기존 저장 시각(예: 07:20)도 목록 맨 위에 표시한다.
 */
export function PixelDateTimeSplit({
  value = '',
  onChange,
  dateLabel = '날짜',
  timeLabel = '시각',
  min,
  defaultTimeWhenEmpty = '23:59',
  error,
  onClear,
  disabled = false,
  onBg = false,
}) {
  const dateId = useId()
  const timeId = useId()
  const listId = useId()
  const errorId = useId()
  const { date, time } = splitDateTime(value)
  const minDate = min ? splitDateTime(min).date : undefined
  const isCustomTime = Boolean(time && !HALF_HOUR_OPTIONS.includes(time))
  const fieldCls = `px-field font-dungeon ${onBg ? 'px-field-on-bg' : ''}`.trim()

  const handleDateChange = (e) => {
    const nextDate = e.target.value
    if (!nextDate) {
      onChange?.('')
      return
    }
    const nextTime = time || defaultTimeWhenEmpty || '00:00'
    onChange?.(`${nextDate}T${nextTime}`)
  }

  const handleTimeChange = (e) => {
    const nextTime = e.target.value
    if (!nextTime) {
      if (!date) onChange?.('')
      else onChange?.(`${date}T${defaultTimeWhenEmpty || '00:00'}`)
      return
    }
    const nextDate = date || todayDateString()
    onChange?.(`${nextDate}T${nextTime}`)
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center justify-between mb-1">
            <label htmlFor={dateId} className="text-xs font-bold text-sub">{dateLabel}</label>
          </div>
          <input
            id={dateId}
            type="date"
            value={date}
            min={minDate}
            disabled={disabled}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={handleDateChange}
            className={fieldCls}
          />
        </div>
        <div className="min-w-0">
          <div className="flex items-center justify-between mb-1">
            <label htmlFor={timeId} className="text-xs font-bold text-sub">{timeLabel}</label>
            {onClear && value && (
              <button
                type="button"
                onClick={onClear}
                disabled={disabled}
                className="px-tbtn px-tbtn-inline text-sub"
              >
                지우기
              </button>
            )}
          </div>
          <input
            id={timeId}
            type="time"
            list={listId}
            value={time}
            disabled={disabled}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={handleTimeChange}
            className={`${fieldCls} relative`}
          />
          <datalist id={listId}>
            {isCustomTime && <option value={time} />}
            {HALF_HOUR_OPTIONS.map((slot) => (
              <option key={slot} value={slot} />
            ))}
          </datalist>
        </div>
      </div>
      {error && (
        <p id={errorId} role="alert" className="px-field-err">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * 임시저장 복원 안내 띠 (설계 §5).
 */
export function DraftRestoredStrip({
  onDiscard,
  message = '임시저장한 내용을 불러왔어요.',
  discardLabel = '지우기',
}) {
  return (
    <div className="px-draft-strip" role="status">
      <span className="flex-1 min-w-0">{message}</span>
      <button type="button" onClick={onDiscard} className="px-tbtn px-tbtn-inline">
        {discardLabel}
      </button>
    </div>
  )
}
