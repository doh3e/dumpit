import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import PixelIcon from '../common/PixelIcon'

const POP_MS = 1100

// x, y는 튀김 가운데 기준 화면 좌표다. reduced motion에서는 CSS가 움직임만 멈추고 같은 시간 뒤 사라진다.
export default function CoinPop({ x, y, amount, onDone }) {
  const onDoneRef = useRef(onDone)
  useEffect(() => { onDoneRef.current = onDone })

  useEffect(() => {
    const timer = setTimeout(() => onDoneRef.current?.(), POP_MS)
    return () => clearTimeout(timer)
  }, [])

  const negative = amount < 0
  // U+2212(−)는 둥근모 서브셋에 없다 — ASCII 하이픈을 쓴다.
  const text = negative ? `-${Math.abs(amount)}` : `+${amount}`
  return createPortal(
    <div
      aria-hidden="true"
      className={`coin-pop font-dungeon ${negative ? 'text-danger' : 'text-primary'}`}
      style={{ left: x, top: y }}
    >
      <PixelIcon name="coin" size={24} />
      <span>{text}</span>
    </div>,
    document.body,
  )
}
