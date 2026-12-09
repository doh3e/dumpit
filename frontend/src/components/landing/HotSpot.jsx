import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

// index.css .sbx-tip의 calc(100% + 8px)와 같아야 한다
const GAP = 8
const EDGE = 8

// 말풍선은 번호 칸 옆(side='start'면 오른쪽, 'end'면 왼쪽)에 띄운다. 창 안에 다 들어가지 않으면
// 번호 칸 아래로 내리고 창 가장자리 안쪽으로 민다 — 좁은 폭에서 창 밖으로 잘리지 않게 한다.
function placeBubble(wrap, bubble, side) {
  const bound = (wrap.closest('.px-window') ?? document.documentElement).getBoundingClientRect()
  if (bound.width === 0) return null
  const anchor = wrap.getBoundingClientRect()
  const { width } = bubble.getBoundingClientRect()
  const fitsBeside = side === 'end'
    ? anchor.left - GAP - width >= bound.left + EDGE
    : anchor.right + GAP + width <= bound.right - EDGE
  if (fitsBeside) return null
  const preferred = side === 'end' ? anchor.right - width : anchor.left
  const left = Math.max(bound.left + EDGE, Math.min(preferred, bound.right - EDGE - width))
  return Math.round(left - anchor.left)
}

export default function HotSpot({ n, title, side = 'start', className = '', children }) {
  const [open, setOpen] = useState(false)
  const [belowX, setBelowX] = useState(null)
  const wrapRef = useRef(null)
  const bubbleRef = useRef(null)
  const bubbleId = useId()

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useLayoutEffect(() => {
    if (open && wrapRef.current && bubbleRef.current) setBelowX(placeBubble(wrapRef.current, bubbleRef.current, side))
  }, [open, side])

  const below = open && belowX != null
  return (
    <span ref={wrapRef} className={`sbx-hot-wrap ${className}`.trim()}>
      <button
        type="button"
        aria-label={`설명 ${n}: ${title}`}
        aria-expanded={open}
        aria-controls={open ? bubbleId : undefined}
        onClick={() => {
          setBelowX(null)
          setOpen((v) => !v)
        }}
        className="sbx-hot px-hit font-dungeon"
      >
        {n}
      </button>
      {open && (
        <span
          ref={bubbleRef}
          id={bubbleId}
          data-side={side}
          data-below={below ? '' : undefined}
          style={below ? { left: `${belowX}px` } : undefined}
          className="sbx-tip px-pop font-sans font-normal"
        >
          <span className="sbx-tip-n font-dungeon" aria-hidden="true">{n}</span>
          <b className="font-galmuri">{title}</b>
          <br />
          {children}
        </span>
      )}
    </span>
  )
}
