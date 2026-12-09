// 시드 고정 의사난수(mulberry32) — 렌더마다 별이 움직이지 않고, 가운데 기둥(18~82%)은 비워 글자를 가리지 않는다.
function mulberry32(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const STARS = (() => {
  const rand = mulberry32(11)
  return Array.from({ length: 46 }, () => {
    let x = rand() * 100
    while (x > 18 && x < 82) x = rand() * 100
    const y = rand() * 100
    const r = rand()
    return { x: x.toFixed(1), y: y.toFixed(1), kind: r < 0.55 ? 's1' : r < 0.88 ? 's2' : 's3' }
  })
})()

export default function LandingStars() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {STARS.map((s, i) => (
        <i key={i} className={`land-star ${s.kind}`} style={{ left: `${s.x}%`, top: `${s.y}%` }} />
      ))}
    </div>
  )
}
