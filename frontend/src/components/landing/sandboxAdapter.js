import { isSameLocalDate, parseDate } from '../../utils/dates'
import { toOrbitItem } from '../dashboard/orbitItems'
import { DEMO_EVENTS, DEMO_TASKS, demoDate } from './sandboxData'

const pad2 = (n) => String(n).padStart(2, '0')

// 백엔드 LocalDateTime 직렬화와 같은 시간대 없는 문자열 — parseDate가 현지 시각으로 읽는다
function localIso(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:00`
}

function dayOffsetOf(seed, now) {
  if (seed.weekday == null) return seed.day
  return (seed.weekday - now.getDay() + 7) % 7
}

/** 서버 태스크 모양(TaskRow·CalendarView tasks·taskTabs). taskId는 DEMO_TASKS 순번 + 1이다 */
export function toDemoTask(seed, index, now) {
  const day = dayOffsetOf(seed, now)
  return {
    taskId: index + 1,
    title: seed.title,
    category: seed.category,
    deadline: day == null ? null : localIso(demoDate(day, seed.time, now)),
    estimatedMinutes: seed.minutes,
    status: 'TODO',
    parentTaskId: null,
    routineId: null,
  }
}

export function demoTasks(now) {
  return DEMO_TASKS.map((seed, index) => toDemoTask(seed, index, now))
}

/** CalendarView events 모양 + 가져오기에 쓸 category·estimatedMinutes */
export function demoEvents(now) {
  return DEMO_EVENTS.map(({ id, summary, day, start, end, category, minutes }) => ({
    id,
    summary,
    start: localIso(demoDate(day, start, now)),
    end: localIso(demoDate(day, end, now)),
    category,
    estimatedMinutes: minutes,
  }))
}

/** 궤도선 점 — now와 같은 날 마감인 할 일만, 대시보드와 같은 변환(toOrbitItem)으로 */
export function demoOrbitItems(tasks, now) {
  return tasks
    .filter((task) => {
      const at = parseDate(task.deadline)
      return at != null && isSameLocalDate(at, now)
    })
    .map(toOrbitItem)
}
