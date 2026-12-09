import { parseDate } from './dates'

function sameInstant(a, b) {
  const left = parseDate(a)
  const right = parseDate(b)
  if (!left || !right) return !left && !right
  return left.getTime() === right.getTime()
}

// 백엔드가 externalEventId를 안 내줘서 제목·시각 일치로 판정한다. 오래전에 끝낸 일·제목이나 시각을 바꾼 태스크는 다시 가져올 수 있다.
export function isEventImported(event, tasks) {
  if (!event || !Array.isArray(tasks)) return false
  return tasks.some((task) => task?.title === event.summary
    && sameInstant(task.startTime, event.start)
    && sameInstant(task.endTime, event.end))
}
