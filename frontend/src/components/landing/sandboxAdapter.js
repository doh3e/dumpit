import { isSameLocalDate, parseDate } from '../../utils/dates'
import { toOrbitItem } from '../dashboard/orbitItems'
import { sortByDeadline } from '../dashboard/taskTabs'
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

function endOfDay(now, days) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 23, 59, 59, 999)
}

// 백엔드 TaskPlanningServiceImpl.bucketOf와 같은 규칙이다 — 바뀌면 같이 바꾼다.
// 다른 점 하나: 체험판은 끝낸 일도 제 칸에 남겨 줄 그어 보인다(시안 .lr.ok, 목록 체크 ↔ 해제). 그래서 끝낸 일은 마감 지남으로 보내지 않는다
function bucketOf(task, now) {
  const deadline = parseDate(task.deadline)
  if (!deadline) return 'someday'
  if (task.status !== 'DONE' && deadline < now) return 'overdue'
  if (deadline <= endOfDay(now, 0)) return 'today'
  if (deadline <= endOfDay(now, 1)) return 'tomorrow'
  if (deadline <= endOfDay(now, 7)) return 'next7Days'
  return 'later'
}

/** taskTabs(tabRows·countOpen·nextTaskText)가 읽는 대시보드 sections 모양. 칸마다 마감순이고 recentDone은 늘 비어 있다 */
export function demoSections(tasks, now) {
  const sections = { overdue: [], today: [], tomorrow: [], next7Days: [], later: [], someday: [], recentDone: [] }
  for (const task of sortByDeadline(tasks)) sections[bucketOf(task, now)].push(task)
  return sections
}

/** 실제 가져오기(MiniCalendar)처럼 마감 = 끝 시각, 시작·끝을 남겨 isEventImported가 알아본다. gc = 구글 캘린더에서 온 일 */
export function importedTask(event, taskId) {
  return {
    taskId,
    title: event.summary,
    category: event.category,
    deadline: event.end ?? event.start,
    startTime: event.start,
    endTime: event.end,
    estimatedMinutes: event.estimatedMinutes,
    status: 'TODO',
    parentTaskId: null,
    routineId: null,
    gc: true,
  }
}
