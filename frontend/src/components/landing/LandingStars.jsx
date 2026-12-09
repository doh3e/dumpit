import { useLayoutEffect, useRef, useState } from 'react'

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
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, kind: r < 0.55 ? 's1' : r < 0.88 ? 's2' : 's3' }
  })
})()

// 별 하나가 차지하는 칸(십자 별 포함, 3px 중심 기준 -3..+6)과 글자·점선 사이에 두는 여백
const BOX = 9
const OFFSET = 3
const PAD = 4

const intersects = (a, b) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

// 부모 안의 [data-land-solid] 요소(로고·글자·버튼·점선·바닥줄 등)와 겹치는 별은 그리지 않는다.
// 체험판처럼 높이가 바뀌는 구역이 있어 퍼센트 띠로는 못 막으므로 레이아웃을 재서 거른다. 시드는 고정이라 결과는 결정적이다.
export default function LandingStars() {
  const ref = useRef(null)
  const [visible, setVisible] = useState(null)

  useLayoutEffect(() => {
    const layer = ref.current
    const host = layer?.parentElement
    if (!host) return undefined
    const measure = () => {
      const base = layer.getBoundingClientRect()
      const solids = [...host.querySelectorAll('[data-land-solid]')].map((el) => {
        const r = el.getBoundingClientRect()
        return { left: r.left - base.left - PAD, top: r.top - base.top - PAD, right: r.right - base.left + PAD, bottom: r.bottom - base.top + PAD }
      })
      setVisible(
        STARS.filter((s) => {
          const left = (s.x / 100) * base.width - OFFSET
          const top = (s.y / 100) * base.height - OFFSET
          const box = { left, top, right: left + BOX, bottom: top + BOX }
          return !solids.some((r) => intersects(box, r))
        }),
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(host)
    host.querySelectorAll('[data-land-solid]').forEach((el) => ro.observe(el))
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={ref} data-testid="land-stars" aria-hidden="true" className="pointer-events-none absolute inset-0">
      {(visible ?? []).map((s) => (
        <i key={`${s.x}-${s.y}`} className={`land-star ${s.kind}`} style={{ left: `${s.x}%`, top: `${s.y}%` }} />
      ))}
    </div>
  )
}
