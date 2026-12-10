import { TaskDateTimeField } from './TaskTimeInputs'
import { iconProps } from '../assets/icons'
import { DEADLINE_MODES } from '../utils/deadlineMode'

const ALL_MODES = DEADLINE_MODES.map((m) => m.value)
// AI 모드를 뺀 자리에서는 "AI가 마감을 지어내지 않아요" 문구가 맥락에 맞지 않는다.
const HELP_WITHOUT_AI = { NONE: '기한 없는 일로 만들어요.' }

// modes: 보일 모드와 순서. 기본은 네 모드 전부(브레인덤프 결과 화면은 AI를 뺀 세 모드를 넘긴다).
export default function DeadlineModeField({ mode, onModeChange, deadline, onDeadlineChange, minDeadline, modes = ALL_MODES }) {
  const shown = modes.map((value) => DEADLINE_MODES.find((m) => m.value === value)).filter(Boolean)
  // 모드를 따로 고른 호출(브레인덤프 결과 화면)만 터치 목표 48을 맞춘다.
  const touch48 = modes !== ALL_MODES
  const selected = shown.find((m) => m.value === mode)
  const help = !modes.includes('AI') && HELP_WITHOUT_AI[mode] ? HELP_WITHOUT_AI[mode] : selected?.help
  return (
    <div className="space-y-2">
      <span className="block text-xs font-bold text-sub">마감</span>
      <div className="flex flex-wrap gap-1.5">
        {shown.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => onModeChange(m.value)}
            aria-pressed={mode === m.value}
            className={`btn-refined !rounded-full !px-3 text-xs ${touch48 ? 'min-h-12' : ''} ${mode === m.value ? 'btn-refined-selected' : ''}`}
          >
            {m.icon ? (
              <span className="inline-flex items-center gap-1">
                <img {...iconProps(m.icon, 14)} alt="" className="w-3.5 h-3.5 object-contain" />
                {m.label}
              </span>
            ) : (
              m.label
            )}
          </button>
        ))}
      </div>
      <p className="text-[0.6875rem] font-semibold text-sub">{help}</p>
      {mode === 'CUSTOM' && (
        <TaskDateTimeField
          label="마감 시간"
          value={deadline}
          min={minDeadline}
          defaultTimeWhenEmpty="23:59"
          onChange={onDeadlineChange}
        />
      )}
    </div>
  )
}
