import PixelMark from './PixelMark'

export function PixelCheckbox({ checked, onChange, label, disabled, className = '' }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={!!checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => onChange?.(!checked, e)}
      className={`px-check px-hit ${className}`.trim()}
    >
      <PixelMark name="check" size={12} />
    </button>
  )
}

// 클릭 영역은 상자와 children(라벨)을 함께 감싼 button이다. 64×64는 상자 크기다.
export function BigCheckButton({ label, done = false, disabled, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex flex-col items-center gap-2 bg-transparent p-0"
    >
      <span className="px-check-lg" data-state={done ? 'done' : 'rest'} data-testid="big-check-box">
        <PixelMark name="check" size={48} />
      </span>
      {children}
    </button>
  )
}
