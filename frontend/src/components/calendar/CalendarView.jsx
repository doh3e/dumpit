import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import PixelMark from '../common/PixelMark'
import { formatTime, parseDate } from '../../utils/dates'

const DAYS = ['일', '월', '화', '수', '목', '금', '토']
// 웹 달력 칸(196px)보다 상자(244px)가 넓다 — 화면 가장자리에서 이만큼 안쪽으로 밀어 가로 스크롤을 막는다.
// [data-pop-bound] 조상(랜딩 체험판 창)이 있으면 그 상자 안에 둔다: 가로로 밀고, 아래로 넘치면 날짜 위로 연다.
const VIEWPORT_EDGE = 8
// index.css .cal-pop의 top·bottom calc(100% + 6px)와 같아야 한다
const POP_GAP = 6

function groupByDay(items, dateOf, year, month) {
  const map = new Map()
  for (const item of items ?? []) {
    const date = parseDate(dateOf(item))
    if (!date || date.getFullYear() !== year || date.getMonth() !== month) continue
    const day = date.getDate()
    if (!map.has(day)) map.set(day, [])
    map.get(day).push(item)
  }
  return map
}

function alignOf(column) {
  if (column <= 1) return 'start'
  if (column >= 5) return 'end'
  return 'center'
}

function eventTime(event) {
  const start = formatTime(event.start)
  const end = formatTime(event.end)
  if (start && end) return `${start} ~ ${end}`
  return start ?? end ?? ''
}

function ImportButton({ state, describedBy, onClick }) {
  const done = state === 'done'
  const busy = state === 'busy'
  return (
    <button
      type="button"
      disabled={done || busy}
      aria-describedby={describedBy}
      onClick={onClick}
      className={`cal-imp px-hit font-galmuri text-[.78125rem] font-bold ${done || busy ? 'text-sub' : 'text-primary'}`}
    >
      {done && <PixelMark name="check" size={12} />}
      {done ? '태스크로 가져왔어요' : busy ? '가져오는 중…' : '+ 태스크로 가져오기'}
    </button>
  )
}

// API를 모른다 — 대시보드(MiniCalendar)와 체험판이 같은 격자를 쓴다. 가져오기 상태는 importStateOf가 정한다.
export default function CalendarView({
  year,
  month,
  today = new Date(),
  tasks = [],
  events = [],
  onPrevMonth,
  onNextMonth,
  importStateOf,
  onImport,
}) {
  const baseId = useId()
  const peekId = `${baseId}-peek`
  const monthKey = `${year}-${month}`
  const gridRef = useRef(null)
  const popRef = useRef(null)
  // 닫은 뒤 날짜로 포커스를 돌려줄 때는 미리보기를 다시 열지 않는다
  const restoringFocus = useRef(false)

  const [hoverDay, setHoverDay] = useState(null)
  const [focusDay, setFocusDay] = useState(null)
  const [pin, setPin] = useState(null)
  // Escape·닫기는 포커스·hover가 남아 있어도 미리보기를 닫는다. 다음 hover·focus가 다시 연다.
  const [dismissed, setDismissed] = useState(false)

  const cells = useMemo(() => {
    const blanks = new Date(year, month, 1).getDay()
    const count = new Date(year, month + 1, 0).getDate()
    return [...Array(blanks).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)]
  }, [year, month])
  const tasksByDay = useMemo(() => groupByDay(tasks, (task) => task.deadline, year, month), [tasks, year, month])
  const eventsByDay = useMemo(() => groupByDay(events, (event) => event.start, year, month), [events, year, month])

  const todayDay = today && today.getFullYear() === year && today.getMonth() === month ? today.getDate() : null
  const hasItems = (day) => tasksByDay.has(day) || eventsByDay.has(day)
  const pinnedDay = pin?.key === monthKey && hasItems(pin.day) ? pin.day : null
  const peekDay = dismissed ? null : (hoverDay ?? focusDay)
  const shownDay = pinnedDay ?? (peekDay != null && hasItems(peekDay) ? peekDay : null)
  const pinned = shownDay != null && shownDay === pinnedDay

  // 상자 안에 포커스가 있었으면 날짜로 돌려준다 — 상자가 사라지면 포커스가 body로 빠진다
  const dismiss = useCallback((day) => {
    const hadFocus = popRef.current?.contains(document.activeElement)
    setPin(null)
    setDismissed(true)
    const button = hadFocus ? gridRef.current?.querySelector(`[data-day="${day}"]`) : null
    if (!button) return
    restoringFocus.current = true
    button.focus({ preventScroll: true })
    restoringFocus.current = false
  }, [])

  useEffect(() => {
    if (shownDay == null) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') dismiss(shownDay)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [shownDay, dismiss])

  useEffect(() => {
    if (pinnedDay == null) return undefined
    const onMouseDown = (event) => {
      const cell = gridRef.current?.querySelector(`[data-cell="${pinnedDay}"]`)
      if (cell?.contains(event.target)) return
      setPin(null)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [pinnedDay])

  useLayoutEffect(() => {
    const pop = popRef.current
    if (!pop) return
    pop.style.setProperty('--pop-shift', '0px')
    pop.removeAttribute('data-above')
    const viewport = document.documentElement.clientWidth
    if (!viewport) return
    const bound = pop.closest('[data-pop-bound]')?.getBoundingClientRect()
    const minX = Math.max(0, bound?.left ?? 0) + VIEWPORT_EDGE
    const maxX = Math.min(viewport, bound?.right ?? viewport) - VIEWPORT_EDGE
    const { left, right, bottom, height } = pop.getBoundingClientRect()
    let shift = 0
    if (right > maxX) shift = maxX - right
    if (left + shift < minX) shift = minX - left
    pop.style.setProperty('--pop-shift', `${Math.round(shift)}px`)
    if (!bound || bottom <= bound.bottom - VIEWPORT_EDGE) return
    const cellTop = pop.parentElement.getBoundingClientRect().top
    if (cellTop - POP_GAP - height >= bound.top + VIEWPORT_EDGE) pop.setAttribute('data-above', '')
  }, [shownDay, pinned, monthKey, tasksByDay, eventsByDay])

  function enter(day) {
    setHoverDay(day)
    setDismissed(false)
  }

  function focus(day) {
    setFocusDay(day)
    if (!restoringFocus.current) setDismissed(false)
  }

  function togglePin(day) {
    if (pinnedDay === day) {
      setPin(null)
      setDismissed(true)
      return
    }
    setPin({ key: monthKey, day })
    setDismissed(false)
  }

  function changeMonth(handler) {
    setPin(null)
    handler?.()
  }

  function stateOf(event) {
    return importStateOf?.(event) ?? 'idle'
  }

  function handleImport(event) {
    if (stateOf(event) !== 'idle') return
    // 누른 버튼이 곧 disabled가 되면 포커스가 body로 빠진다 — 상자에 붙잡아 둔다.
    // preventScroll 필수: 스크롤되면 더블클릭의 두 번째 클릭이 아래 일정의 가져오기 버튼에 떨어진다
    popRef.current?.focus({ preventScroll: true })
    onImport?.(event)
  }

  function renderPopover(day, column) {
    const rows = [
      ...(tasksByDay.get(day) ?? []).map((task, i) => ({ kind: 'task', item: task, key: `t-${task.taskId ?? i}` })),
      ...(eventsByDay.get(day) ?? []).map((event, i) => ({ kind: 'event', item: event, key: `e-${event.id ?? i}` })),
    ]
    return (
      <div
        ref={popRef}
        id={pinned ? undefined : peekId}
        role={pinned ? 'group' : 'tooltip'}
        aria-label={pinned ? `${month + 1}월 ${day}일 일정` : undefined}
        tabIndex={pinned ? -1 : undefined}
        className="cal-pop px-pop"
        data-align={alignOf(column)}
        data-peek={pinned ? undefined : ''}
      >
        <div className="cal-pop-head font-galmuri text-[.8125rem] font-bold">
          <span>
            {`${month + 1}월 ${day}일(${DAYS[column]})`}
            {!pinned && <> <small className="text-[.6875rem] font-normal text-sub">· 눌러서 고정</small></>}
          </span>
          {pinned && (
            <button
              type="button"
              aria-label="미리보기 닫기"
              onClick={() => dismiss(day)}
              className="px-hit border-0 bg-transparent p-0 text-xs font-normal text-sub hover:text-dark"
            >
              닫기
            </button>
          )}
        </div>
        {rows.map(({ kind, item, key }, i) => {
          const titleId = `${baseId}-${key}`
          return (
            <div key={key} className={`cal-item${i > 0 ? ' px-dots' : ''}`}>
              <i className={kind === 'task' ? 'bg-primary' : 'gcal-dot'} aria-hidden="true" />
              <div className="min-w-0">
                <p id={titleId} className="text-[.84375rem] font-semibold text-dark">{kind === 'task' ? item.title : item.summary}</p>
                <p className="font-dungeon text-xs text-sub">
                  {kind === 'task' ? `마감 ${formatTime(item.deadline)}` : eventTime(item)}
                </p>
                {kind === 'event' && pinned && onImport && (
                  <ImportButton state={stateOf(item)} describedBy={titleId} onClick={() => handleImport(item)} />
                )}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="cal">
      <div className="px-strip cal-strip">
        <span className="font-dungeon text-sm text-dark">{`${year}. ${month + 1}`}</span>
        <span className="flex items-center gap-[8px]">
          <button type="button" aria-label="이전 달" onClick={() => changeMonth(onPrevMonth)} className="cal-nav px-hit font-dungeon text-sm">
            &lt;
          </button>
          <button type="button" aria-label="다음 달" onClick={() => changeMonth(onNextMonth)} className="cal-nav px-hit font-dungeon text-sm">
            &gt;
          </button>
        </span>
      </div>

      <div ref={gridRef} className="cal-grid">
        {DAYS.map((name) => (
          <div key={name} className="cal-dow font-galmuri text-[.71875rem] text-sub">{name}</div>
        ))}
        {cells.map((day, index) => {
          if (day == null) return <div key={`blank-${index}`} className="cal-cell" />
          const dayTasks = tasksByDay.get(day)
          const dayEvents = eventsByDay.get(day)
          const has = Boolean(dayTasks || dayEvents)
          const isToday = day === todayDay
          const open = shownDay === day
          const label = `${month + 1}월 ${day}일${dayTasks ? `, 할 일 ${dayTasks.length}개` : ''}${dayEvents ? `, 일정 ${dayEvents.length}개` : ''}`
          return (
            <div key={day} className="cal-cell" data-cell={day} data-open={open ? '' : undefined}>
              <button
                type="button"
                data-day={day}
                data-has={has ? '' : undefined}
                data-today={isToday ? '' : undefined}
                aria-current={isToday ? 'date' : undefined}
                aria-label={label}
                aria-expanded={has ? pinnedDay === day : undefined}
                aria-describedby={open && !pinned ? peekId : undefined}
                tabIndex={has ? undefined : -1}
                onMouseEnter={has ? () => enter(day) : undefined}
                onMouseLeave={has ? () => setHoverDay(null) : undefined}
                onFocus={has ? () => focus(day) : undefined}
                onBlur={has ? () => setFocusDay(null) : undefined}
                onClick={has ? () => togglePin(day) : undefined}
                className={`cal-day font-dungeon text-xs${isToday ? ' text-primary' : ''}`}
              >
                {day}
                {has && (
                  <span className="cal-dots" aria-hidden="true">
                    {dayTasks && <i className="bg-primary" />}
                    {dayEvents && <i className="gcal-dot" />}
                  </span>
                )}
              </button>
              {open && renderPopover(day, index % 7)}
            </div>
          )
        })}
      </div>

      <div className="cal-legend text-xs text-sub">
        <span><i className="bg-primary" aria-hidden="true" />태스크</span>
        <span><i className="gcal-dot" aria-hidden="true" />구글 캘린더</span>
      </div>
    </div>
  )
}
