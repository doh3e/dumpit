import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import PixelSprite from '../PixelSprite'
import useDevicePixelRatio from '../../hooks/useDevicePixelRatio'
import { crispPx } from '../../utils/crispPx'
import { PLANET_SPRITES } from '../../shop/registry'
import { DEFAULT_END_HOUR, DEFAULT_START_HOUR, activeHours, orbitPos } from './orbitPos'

const LABEL_MIN_GAP = 7
// 좁은 폭에서는 7%가 "HH:MM" 한 글자 너비보다 좁아 글자가 겹친다 — 그때는 글자 너비 + 이만큼을 최소 간격으로 쓴다.
const LABEL_SPACE_PX = 4
// .orbit-line 좌우 margin(6px)과 같아야 한다 — 말풍선이 궤도선 틀 밖으로 이만큼까지만 나간다.
const TIP_EDGE = 6

const pad2 = (n) => String(n).padStart(2, '0')
const hhmm = (date) => `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
const minutesText = (minutes) => (Number.isFinite(minutes) && minutes > 0 ? `${minutes}분 소요` : '')

function dotName(item, time) {
  const minutes = minutesText(item.minutes)
  return `${item.title}, ${time} 마감${minutes ? `, ${minutes}` : ''}${item.done ? ', 끝냄' : ''}`
}

// 행성 상자(지금 위치 가운데 ± 반폭)가 끝 글자와 가로로 겹치는지. 세로는 늘 겹친다(행성 8~40px, 끝 글자 22px부터).
// 둘 다 .orbit-line 왼쪽 끝 기준 px다. 아직 재지 못했으면(폭 0) 겹치지 않는 것으로 본다.
function coversLabel(planetCenter, planetSize, label) {
  if (!label || label.width <= 0) return false
  const half = planetSize / 2
  return planetCenter - half < label.left + label.width && planetCenter + half > label.left
}

function layoutDots(items, start, end, minGap) {
  const dots = (items ?? [])
    .filter((item) => item?.at instanceof Date && !Number.isNaN(item.at.getTime()))
    .map((item, index) => ({ item, index, pos: orbitPos(item.at, start, end), time: hhmm(item.at) }))
    .sort((a, b) => a.pos - b.pos || a.item.at - b.item.at || a.index - b.index)
  let lastShown = -Infinity
  for (const dot of dots) {
    dot.labelHidden = dot.pos - lastShown < minGap
    if (!dot.labelHidden) lastShown = dot.pos
  }
  return dots
}

export default function OrbitLine({ startHour = DEFAULT_START_HOUR, endHour = DEFAULT_END_HOUR, now = new Date(), items, planet }) {
  const { start, end } = activeHours(startHour, endHour)
  const dpr = useDevicePixelRatio()
  const planetSize = crispPx(32, 32, dpr)
  const nowPos = orbitPos(now, start, end)
  const [labelGap, setLabelGap] = useState(LABEL_MIN_GAP)
  const dots = layoutDots(items, start, end, labelGap)

  const lineRef = useRef(null)
  const probeRef = useRef(null)
  const startLabelRef = useRef(null)
  const endLabelRef = useRef(null)
  const [ends, setEnds] = useState({ width: 0, start: null, end: null })
  const tipRef = useRef(null)
  const pinnedDotRef = useRef(null)
  const [hoverId, setHoverId] = useState(null)
  const [focusId, setFocusId] = useState(null)
  const [pinnedId, setPinnedId] = useState(null)
  // Escape는 포커스·hover가 남아 있어도 말풍선을 닫는다. 다음 hover·focus·누름이 다시 연다.
  const [dismissed, setDismissed] = useState(false)
  const [tipShift, setTipShift] = useState(0)

  const shownId = dismissed ? null : (hoverId ?? focusId ?? pinnedId)
  const shown = shownId == null ? null : dots.find((dot) => dot.item.id === shownId)
  const open = Boolean(shown)
  const shownPos = shown?.pos
  const shownTitle = shown?.item.title

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      setPinnedId(null)
      setDismissed(true)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (pinnedId == null) return undefined
    const onMouseDown = (event) => {
      if (pinnedDotRef.current?.contains(event.target) || tipRef.current?.contains(event.target)) return
      setPinnedId(null)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [pinnedId])

  // 글자 크기 설정(rem)도 글자 너비를 바꾸므로 줄과 견본 글자·끝 글자를 함께 지켜본다.
  useLayoutEffect(() => {
    const line = lineRef.current
    const probe = probeRef.current
    const startLabel = startLabelRef.current
    const endLabel = endLabelRef.current
    if (!line || !probe) return undefined
    const box = (el) => (el ? { left: el.offsetLeft, width: el.offsetWidth } : null)
    const measure = () => {
      const width = line.getBoundingClientRect().width
      const labelWidth = probe.offsetWidth
      const needed = width > 0 && labelWidth > 0 ? ((labelWidth + LABEL_SPACE_PX) / width) * 100 : 0
      setLabelGap(Math.max(LABEL_MIN_GAP, needed))
      setEnds({ width, start: box(startLabel), end: box(endLabel) })
    }
    measure()
    if (typeof ResizeObserver !== 'function') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(line)
    observer.observe(probe)
    if (startLabel) observer.observe(startLabel)
    if (endLabel) observer.observe(endLabel)
    return () => observer.disconnect()
  }, [])

  // 줄 끝 점의 말풍선이 화면 밖(좁은 폭에서 가로 스크롤)으로 나가지 않게 안쪽으로 밀고, 꼬리는 반대로 밀어 점을 가리킨다.
  useLayoutEffect(() => {
    if (shownPos == null || !tipRef.current || !lineRef.current) return
    const line = lineRef.current.getBoundingClientRect()
    const half = tipRef.current.offsetWidth / 2
    const center = line.left + (line.width * shownPos) / 100
    const min = line.left - TIP_EDGE
    const max = line.right + TIP_EDGE
    let shift = 0
    if (center - half < min) shift = min - (center - half)
    else if (center + half > max) shift = max - (center + half)
    setTipShift(Math.round(shift))
  }, [shownId, shownPos, shownTitle])

  function enter(id) {
    setHoverId(id)
    setDismissed(false)
  }

  function focus(id) {
    setFocusId(id)
    setDismissed(false)
  }

  function togglePin(id, element) {
    if (pinnedId === id) {
      setPinnedId(null)
      setDismissed(true)
      return
    }
    pinnedDotRef.current = element
    setPinnedId(id)
    setDismissed(false)
  }

  const sprite = planet ?? PLANET_SPRITES.default
  // 행성은 옮기지 않는다 — 9시 전·22시 뒤처럼 행성이 줄 끝 시각 글자를 덮으면 그 글자만 숨긴다(장식 글자, 시각은 점 이름이 전한다)
  const planetCenter = ends.width > 0 ? (ends.width * nowPos) / 100 : null
  const hideStart = planetCenter != null && coversLabel(planetCenter, planetSize, ends.start)
  const hideEnd = planetCenter != null && coversLabel(planetCenter, planetSize, ends.end)
  const shownMinutes = shown ? minutesText(shown.item.minutes) : ''

  return (
    <div ref={lineRef} className="orbit-line" role="group" aria-label={`활동 시간 ${start}시부터 ${end}시까지`}>
      <div className="orbit-rail" aria-hidden="true" />
      <div className="orbit-passed" style={{ width: `${nowPos}%` }} aria-hidden="true" />
      <span ref={probeRef} className="orbit-probe font-dungeon text-xs" aria-hidden="true">00:00</span>
      <span
        ref={startLabelRef}
        className="orbit-end orbit-end-start font-dungeon text-xs text-sub"
        style={{ visibility: hideStart ? 'hidden' : undefined }}
        aria-hidden="true"
      >
        {start}시
      </span>
      <span
        ref={endLabelRef}
        className="orbit-end orbit-end-end font-dungeon text-xs text-sub"
        style={{ visibility: hideEnd ? 'hidden' : undefined }}
        aria-hidden="true"
      >
        {end}시
      </span>
      {dots.map(({ item, pos, time, labelHidden }) => (
        <Fragment key={item.id}>
          <button
            type="button"
            className="orbit-dot px-hit"
            style={{ left: `${pos}%` }}
            data-done={item.done ? '' : undefined}
            aria-label={dotName(item, time)}
            onMouseEnter={() => enter(item.id)}
            onMouseLeave={() => setHoverId(null)}
            onFocus={() => focus(item.id)}
            onBlur={() => setFocusId(null)}
            onClick={(event) => togglePin(item.id, event.currentTarget)}
          />
          <span
            className="orbit-time font-dungeon text-xs text-sub"
            style={{ left: `${pos}%`, visibility: labelHidden ? 'hidden' : undefined }}
            aria-hidden="true"
          >
            {time}
          </span>
        </Fragment>
      ))}
      <span
        className="orbit-planet"
        style={{ left: `${nowPos}%`, width: planetSize, height: planetSize, marginLeft: -planetSize / 2 }}
        aria-hidden="true"
      >
        <PixelSprite sprite={sprite} style={{ width: planetSize, height: planetSize }} />
      </span>
      <span className="orbit-now font-galmuri text-xs font-bold text-primary" style={{ left: `${nowPos}%` }} aria-hidden="true">
        지금
      </span>
      {shown && (
        <div
          ref={tipRef}
          role="tooltip"
          className="orbit-tip px-pop"
          style={{ left: `${shown.pos}%`, '--tip-shift': `${tipShift}px` }}
          onMouseEnter={() => enter(shown.item.id)}
          onMouseLeave={() => setHoverId(null)}
        >
          <p className="font-galmuri text-sm font-bold">{shown.item.title}</p>
          <p className="mt-[2px] font-dungeon text-xs text-sub">
            {shownMinutes ? `${shown.time} 마감 · ${shownMinutes}` : `${shown.time} 마감`}
          </p>
        </div>
      )}
    </div>
  )
}
