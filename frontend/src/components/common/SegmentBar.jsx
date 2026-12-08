export default function SegmentBar({ total = 20, filled, label }) {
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
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-on={i < on ? '' : undefined} />
      ))}
    </div>
  )
}
