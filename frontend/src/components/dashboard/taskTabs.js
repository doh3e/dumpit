import { formatDueLabel, isSameLocalDate, parseDate } from '../../utils/dates'

export const TASK_TABS = [
  { id: 'today', label: '오늘' },
  { id: 'tomorrow', label: '내일' },
  { id: 'week', label: '일주일' },
  { id: 'someday', label: '언젠가' },
  { id: 'all', label: '전부' },
]

const ALL_KEYS = ['today', 'tomorrow', 'next7Days', 'later', 'someday']

/** 부모 태스크 바로 뒤에 자식이 오도록 재배열한다. 부모가 같은 목록에 없으면 제자리에 둔다. */
export function groupByParent(list) {
  const byId = new Map(list.map((t) => [t.taskId, t]))
  const childrenOf = new Map()
  for (const t of list) {
    if (t.parentTaskId && byId.has(t.parentTaskId)) {
      if (!childrenOf.has(t.parentTaskId)) childrenOf.set(t.parentTaskId, [])
      childrenOf.get(t.parentTaskId).push(t)
    }
  }
  const result = []
  for (const t of list) {
    if (t.parentTaskId && byId.has(t.parentTaskId)) continue
    result.push(t)
    const kids = childrenOf.get(t.taskId)
    if (kids) result.push(...kids)
  }
  return result
}

/** 마감순 복사본. 마감 없는 일은 끝, 같으면 원래 순서 */
export function sortByDeadline(list) {
  return [...list].sort((a, b) => {
    const ad = parseDate(a.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER
    const bd = parseDate(b.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER
    return ad - bd
  })
}

function tabTasks(sections, tab) {
  const s = (key) => sections[key] || []
  switch (tab) {
    case 'today': return groupByParent(s('today'))
    case 'tomorrow': return groupByParent(s('tomorrow'))
    case 'someday': return groupByParent(s('someday'))
    case 'week': return groupByParent(sortByDeadline([...s('today'), ...s('tomorrow'), ...s('next7Days')]))
    case 'all': return ALL_KEYS.flatMap((key) => groupByParent(s(key)))
    default: return []
  }
}

/** 탭에 보일 행. 기한 초과는 어느 탭이든 맨 위에 overdue: true로 온다. */
export function tabRows(sections, tab) {
  if (!sections) return []
  return [
    ...groupByParent(sections.overdue || []).map((task) => ({ task, overdue: true })),
    ...tabTasks(sections, tab).map((task) => ({ task, overdue: false })),
  ]
}

/** 머리줄 개수 — 보이는 행 중 끝나지 않은 행(마감 지남 포함) */
export function countOpen(rows) {
  return rows.filter((r) => r.task.status !== 'DONE').length
}

export function doneToday(sections, now = new Date()) {
  return (sections?.recentDone || []).filter((t) => {
    if (t.status !== 'DONE') return false
    const at = parseDate(t.completedAt)
    return at != null && isSameLocalDate(at, now)
  })
}

const HERO_KEYS = ['overdue', 'today']
const NEXT_KEYS = [...HERO_KEYS, 'tomorrow', 'next7Days', 'later']
const isOpen = (task) => task != null && task.status !== 'DONE' && task.status !== 'CANCELLED'

/**
 * 추천(nowSuggestion.task)이 없을 때 히어로에 올릴 일 — 마감 지남·오늘 칸에서 끝나지 않은 일 중 마감이 가장 이른 것.
 * 서버는 활동시간 밖(SLEEP)이면 추천을 비워 보내므로 이것이 없으면 남은 일이 있어도 히어로가 비어 보인다. 대시보드와 체험판 ③이 같이 쓴다.
 */
export function heroFallbackTask(sections) {
  return sortByDeadline(HERO_KEYS.flatMap((key) => sections?.[key] ?? []).filter(isOpen))[0] ?? null
}

/** 히어로 완주·빈 상태의 설명 줄 — 히어로에 보이는 일을 빼고, 마감이 가장 이른 끝나지 않은 일(마감 지남·오늘이 내일 이후보다 앞선다) */
export function nextTaskText(sections, now = new Date(), hero = null) {
  const upcoming = NEXT_KEYS
    .flatMap((key) => sections?.[key] ?? [])
    .filter((task) => isOpen(task) && parseDate(task.deadline) && task.taskId !== hero?.taskId)
    .sort((a, b) => parseDate(a.deadline) - parseDate(b.deadline))
  const next = upcoming[0]
  return next ? `다음은 ${formatDueLabel(next.deadline, now)} ${next.title}` : '남은 할 일이 없어요'
}
