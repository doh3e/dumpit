// warn: [from, to] — 1부터 세는 닫힌 구간. 칸이 켜져 있으면 켠 색이 이긴다(CSS 순서).
// blinkHead: 마지막으로 켠 칸이 깜빡인다.
export default function SegmentBar({ total = 20, filled, label, warn, blinkHead = false }) {
  const on = Math.min(Math.max(Math.round(filled) || 0, 0), total)
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={on}
      className="px-seg"
    >
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1
        const inWarn = warn != null && n >= warn[0] && n <= warn[1]
        return (
          <i
            key={i}
            data-on={n <= on ? '' : undefined}
            data-warn={inWarn ? '' : undefined}
            data-head={blinkHead && on > 0 && n === on ? '' : undefined}
          />
        )
      })}
    </div>
  )
}
