import { describe, expect, it } from 'vitest'
import { toOrbitItem } from './orbitItems'

describe('toOrbitItem', () => {
  it('서버 태스크를 OrbitLine 점 모양으로 바꾼다', () => {
    expect(toOrbitItem({
      taskId: 7, title: '빨래', deadline: '2026-09-14T18:30:00', estimatedMinutes: 20, status: 'TODO',
    })).toEqual({ id: 7, title: '빨래', at: new Date(2026, 8, 14, 18, 30), minutes: 20, done: false })
  })

  it('분이 없으면 null, DONE이면 done이다', () => {
    const item = toOrbitItem({ taskId: 1, title: 'a', deadline: [2026, 9, 14, 9, 0], status: 'DONE' })
    expect(item.minutes).toBeNull()
    expect(item.done).toBe(true)
    expect(item.at).toEqual(new Date(2026, 8, 14, 9, 0))
  })
})
