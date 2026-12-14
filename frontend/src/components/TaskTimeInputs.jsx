import { useId } from 'react'
import { PixelDateTimeSplit } from './common/PixelControls'

export function TaskDateTimeField({
  label,
  dateLabel,
  timeLabel,
  value,
  onChange,
  onClear,
  min,
  defaultTimeWhenEmpty,
  error,
}) {
  return (
    <PixelDateTimeSplit
      value={value}
      onChange={(nextValue) => onChange?.({ target: { value: nextValue } })}
      dateLabel={dateLabel || (label ? `${label} 날짜` : '날짜')}
      timeLabel={timeLabel || (label ? `${label} 시각` : '시각')}
      min={min}
      defaultTimeWhenEmpty={defaultTimeWhenEmpty}
      error={error}
      onClear={onClear}
    />
  )
}

export function EstimatedMinutesField({ value, onChange, label = '예상 시간', error, inputRef }) {
  const minutesId = useId()
  const errorId = useId()

  return (
    <div>
      <label htmlFor={minutesId} className="block text-xs font-bold text-sub mb-1">{label}</label>
      <div className="inline-flex items-center gap-2">
        <input
          id={minutesId}
          ref={inputRef}
          type="number"
          value={value}
          onChange={onChange}
          placeholder="60"
          min="1"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          className="px-field px-field-num"
        />
        <span className="text-xs font-bold text-sub">분</span>
      </div>
      {error && <p id={errorId} role="alert" className="px-field-err">{error}</p>}
    </div>
  )
}
