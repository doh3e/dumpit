import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import api, { getApiErrorMessage, isErrorToasted } from '../services/api'
import { googleLoginUrl } from '../services/googleLogin'
import { notifyToast } from '../services/notifyToast'
import { announce } from '../utils/announce'
import { isEventImported } from '../utils/calendarImport'
import CalendarView from './calendar/CalendarView'

const CALENDAR_REFRESH_MS = 10 * 60 * 1000

function isPageVisible() {
  return typeof document === 'undefined'
    || Boolean(window.dumpitDesktop)
    || document.visibilityState === 'visible'
}

const withId = (set, id) => new Set(set).add(id)
function withoutId(set, id) {
  const next = new Set(set)
  next.delete(id)
  return next
}

// onTaskAdded(): 부모의 목록 다시 불러오기. 실패하면 false(또는 reject)를 돌려준다.
// syncKey: 부모가 목록을 다시 불러오는 데 성공할 때마다 바뀌는 값.
export default function MiniCalendar({ tasks = [], onTaskAdded, syncKey }) {
  const today = new Date()
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth())
  const [googleEvents, setGoogleEvents] = useState([])
  const [calendarActionRequired, setCalendarActionRequired] = useState(null)
  const [addingIds, setAddingIds] = useState(() => new Set())
  const [importedIds, setImportedIds] = useState(() => new Set())
  // 같은 틱 연타는 다시 그리기(disabled) 전에 들어온다 — 진행 중·가져온 일정 id를 동기로 막는다
  const lockedIds = useRef(new Set())
  // 애매한 실패 뒤 다시 불러오기도 실패한 일정 — 서버 저장 여부를 모르니 다음 성공한 다시 불러오기(syncKey)까지 잠가 둔다
  const recheckIds = useRef(new Set())

  useEffect(() => {
    if (recheckIds.current.size === 0) return
    const ids = [...recheckIds.current]
    recheckIds.current.clear()
    ids.forEach((id) => lockedIds.current.delete(id))
    setAddingIds((prev) => ids.reduce(withoutId, prev))
  }, [syncKey])

  const prevMonth = () => {
    if (month === 0) { setYear(year - 1); setMonth(11) }
    else setMonth(month - 1)
  }
  const nextMonth = () => {
    if (month === 11) { setYear(year + 1); setMonth(0) }
    else setMonth(month + 1)
  }

  const visibleRange = useMemo(() => ({
    timeMin: new Date(year, month, 1).toISOString(),
    timeMax: new Date(year, month + 1, 1).toISOString(),
  }), [year, month])

  const fetchGoogleEvents = useCallback(({ force = false } = {}) => {
    if (!force && !isPageVisible()) return

    api.get('/calendar/events', { params: visibleRange })
      .then((res) => {
        setGoogleEvents(Array.isArray(res.data) ? res.data : [])
        setCalendarActionRequired(null)
      })
      .catch((error) => {
        setGoogleEvents([])
        const code = error.response?.data?.code
        setCalendarActionRequired(
          ['CALENDAR_PERMISSION_REQUIRED', 'GOOGLE_CALENDAR_RECONNECT_REQUIRED'].includes(code)
            ? code
            : null
        )
      })
  }, [visibleRange])

  useEffect(() => {
    fetchGoogleEvents({ force: true })
    const interval = window.setInterval(fetchGoogleEvents, CALENDAR_REFRESH_MS)
    const fetchWhenVisible = () => {
      if (isPageVisible()) fetchGoogleEvents({ force: true })
    }
    window.addEventListener('focus', fetchWhenVisible)
    document.addEventListener('visibilitychange', fetchWhenVisible)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', fetchWhenVisible)
      document.removeEventListener('visibilitychange', fetchWhenVisible)
    }
  }, [fetchGoogleEvents])

  const requestCalendarPermission = () => {
    window.location.href = googleLoginUrl({ calendarConsent: true })
  }

  const importStateOf = (event) => {
    if (isEventImported(event, tasks) || importedIds.has(event.id)) return 'done'
    return addingIds.has(event.id) ? 'busy' : 'idle'
  }

  const handleAddFromGoogle = async (event) => {
    if (lockedIds.current.has(event.id) || importStateOf(event) !== 'idle') return
    lockedIds.current.add(event.id)
    setAddingIds((prev) => withId(prev, event.id))
    let imported = false
    let awaitingRecheck = false
    try {
      const deadline = event.end || event.start || null
      const startTime = event.start || null
      const endTime = event.end || null

      let estimatedMinutes = null
      if (startTime && endTime) {
        const diff = (new Date(endTime) - new Date(startTime)) / 60000
        if (diff > 0 && diff < 1440) estimatedMinutes = Math.round(diff)
      }

      await api.post('/tasks', {
        title: event.summary,
        description: event.memo || '(구글 캘린더에서 가져옴)',
        deadline,
        estimatedMinutes,
        startTime,
        endTime,
        isLocked: true,
      })
      imported = true
      setImportedIds((prev) => withId(prev, event.id))
      announce(`"${event.summary}" 태스크로 가져왔어요`)
      if (onTaskAdded) onTaskAdded()
    } catch (err) {
      if (!isErrorToasted(err)) notifyToast(getApiErrorMessage(err, '태스크 추가에 실패했어요'))
      // 응답 없음·5xx(504 포함)는 서버가 이미 저장했을 수 있다 — 바로 풀면 다시 눌러 중복 생성·AI 사용량 이중 차감이 된다.
      // 다시 불러와 tasks에 생겼으면 "가져왔어요"가 된 뒤에 잠금을 푼다. 다시 불러오기도 실패하면 잠근 채 둔다.
      const status = err?.response?.status
      if (!err?.response || status >= 500) {
        let refreshed
        try { refreshed = (await onTaskAdded?.()) !== false } catch { refreshed = false }
        if (!refreshed) {
          awaitingRecheck = true
          recheckIds.current.add(event.id)
        }
      }
    } finally {
      if (!imported && !awaitingRecheck) {
        lockedIds.current.delete(event.id)
        setAddingIds((prev) => withoutId(prev, event.id))
      } else if (imported) {
        setAddingIds((prev) => withoutId(prev, event.id))
      }
    }
  }

  return (
    <div>
      <CalendarView
        year={year}
        month={month}
        today={today}
        tasks={tasks}
        events={googleEvents}
        onPrevMonth={prevMonth}
        onNextMonth={nextMonth}
        importStateOf={importStateOf}
        onImport={handleAddFromGoogle}
      />

      {calendarActionRequired && (
        <div className="px-dots mt-[12px] pt-[10px]">
          <p className="text-xs text-dark">
            {calendarActionRequired === 'GOOGLE_CALENDAR_RECONNECT_REQUIRED'
              ? 'Google Calendar 권한 갱신이 필요해요.'
              : 'Google Calendar 일정을 보려면 캘린더 읽기 권한이 필요해요.'}
          </p>
          <button
            type="button"
            onClick={requestCalendarPermission}
            className="px-btn px-hit mt-[8px]"
          >
            {calendarActionRequired === 'GOOGLE_CALENDAR_RECONNECT_REQUIRED' ? '권한 갱신하기' : '권한 허용하기'}
          </button>
        </div>
      )}
    </div>
  )
}
