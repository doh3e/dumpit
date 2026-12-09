import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'

// index.css .sbx-tip의 calc(100% + 8px)와 같아야 한다
const GAP = 8
const EDGE = 8

// 같은 묶음 안에서는 말풍선이 하나만 열린다 — 키보드로 열면 pointerdown이 없어 바깥 누름으로는 못 닫는다
const OpenSpotContext = createContext(null)

export function HotSpotGroup({ children }) {
  const [openId, setOpenId] = useState(null)
  const value = useMemo(() => ({ openId, setOpenId }), [openId])
  return <OpenSpotContext.Provider value={value}>{children}</OpenSpotContext.Provider>
}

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
  const group = useContext(OpenSpotContext)
  const setGroupOpenId = group?.setOpenId
  const spotId = useId()
  const [localOpen, setLocalOpen] = useState(false)
  const open = group ? group.openId === spotId : localOpen
  const [belowX, setBelowX] = useState(null)
  const wrapRef = useRef(null)
  const bubbleRef = useRef(null)
  const bubbleId = `${spotId}-tip`

  const setOpen = useCallback((next) => {
    if (setGroupOpenId) setGroupOpenId((current) => (next ? spotId : current === spotId ? null : current))
    else setLocalOpen(next)
  }, [setGroupOpenId, spotId])

  useEffect(() => () => setGroupOpenId?.((current) => (current === spotId ? null : current)), [setGroupOpenId, spotId])

  useEffect(() => {
    if (!open) return undefined
    const outside = (event) => !wrapRef.current?.contains(event.target)
    const onPointerDown = (event) => {
      if (outside(event)) setOpen(false)
    }
    const onFocusIn = (event) => {
      if (outside(event)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, setOpen])

  useLayoutEffect(() => {
    if (!open) return undefined
    const place = () => {
      if (wrapRef.current && bubbleRef.current) setBelowX(placeBubble(wrapRef.current, bubbleRef.current, side))
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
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
          setOpen(!open)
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
