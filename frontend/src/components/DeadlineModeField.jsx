import { PixelDateTimeSplit } from './common/PixelControls'
import { applyDefaultTime, DEADLINE_MODES } from '../utils/deadlineMode'

const ALL_MODES = DEADLINE_MODES.map((m) => m.value)
// AI 모드를 뺀 자리에서는 "AI가 마감을 지어내지 않아요" 문구가 맥락에 맞지 않는다.
const HELP_WITHOUT_AI = { NONE: '기한 없는 일로 만들어요.' }

// modes: 보일 모드와 순서. 기본은 네 모드 전부(브레인덤프 결과 화면은 AI를 뺀 세 모드를 넘긴다).
// variant="strip": 브레인덤프 결과 편집 칸(시안 dump_v1 A3). 칸 이름은 부르는 쪽 격자가 보이므로 그리지 않고,
// 모드 띠 옆 한 줄에 도움말이나 마감 칸을 둔다.
export default function DeadlineModeField({
  mode, onModeChange, deadline, onDeadlineChange, minDeadline, modes = ALL_MODES, variant = 'stack', error,
}) {
  const shown = modes.map((value) => DEADLINE_MODES.find((m) => m.value === value)).filter(Boolean)
  const selected = shown.find((m) => m.value === mode)
  const help = !modes.includes('AI') && HELP_WITHOUT_AI[mode] ? HELP_WITHOUT_AI[mode] : selected?.help

  if (variant === 'strip') {
    return (
      <div className="dump-dl">
        <span role="group" aria-label="마감" className="px-strip px-strip-fill dump-kt">
          {shown.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => onModeChange(m.value)}
              aria-pressed={mode === m.value}
              className="px-tab px-hit whitespace-nowrap"
            >
              {m.label}
            </button>
          ))}
        </span>
        {mode === 'CUSTOM' ? (
          <input
            type="datetime-local"
            aria-label="마감 시간"
            value={deadline}
            min={minDeadline}
            onChange={(e) => onDeadlineChange({
              ...e,
              target: { ...e.target, value: applyDefaultTime(e.target.value, deadline, '23:59') },
            })}
            className="dump-fld dump-fld-dt px-frame font-dungeon"
          />
        ) : (
          <span className="dump-help">{help}</span>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <span className="block text-xs font-bold text-sub">마감</span>
      <div role="group" aria-label="마감" className="px-strip px-strip-fill gap-1">
        {shown.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => onModeChange(m.value)}
            aria-pressed={mode === m.value}
            className="px-tab px-hit flex-1 text-center whitespace-nowrap"
          >
            {m.label}
          </button>
        ))}
      </div>
      {help && <p className="px-field-help">{help}</p>}
      {mode === 'CUSTOM' && (
        <PixelDateTimeSplit
          dateLabel="마감 날짜"
          timeLabel="마감 시각"
          value={deadline}
          min={minDeadline}
          defaultTimeWhenEmpty="23:59"
          error={error}
          onChange={(nextValue) => onDeadlineChange?.({ target: { value: nextValue } })}
        />
      )}
      {mode !== 'CUSTOM' && error && (
        <p role="alert" className="px-field-err">{error}</p>
      )}
    </div>
  )
}
