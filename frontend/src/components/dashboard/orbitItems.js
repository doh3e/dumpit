import { parseDate } from '../../utils/dates'

/** 서버 태스크 → OrbitLine items 한 칸. 대시보드와 랜딩 체험판이 같이 쓴다 */
export function toOrbitItem(task) {
  return {
    id: task.taskId,
    title: task.title,
    at: parseDate(task.deadline),
    minutes: task.estimatedMinutes ?? null,
    done: task.status === 'DONE',
  }
}
