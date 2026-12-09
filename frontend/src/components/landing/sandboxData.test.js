import { describe, expect, it } from 'vitest'
import { DEMO_DUMP_PARTS, DEMO_DUMP_TEXT, DEMO_EVENTS, DEMO_TASKS, demoDate, demoNow } from './sandboxData'
import { sortByDeadline } from '../dashboard/taskTabs'
import { isEventImported } from '../../utils/calendarImport'
import { demoEvents, demoOrbitItems, demoSections, demoTasks, importedTask } from './sandboxAdapter'

// 시안의 "오늘" = 2026-09-14(월)
const MONDAY = new Date(2026, 8, 14, 9, 0)
const now = demoNow(MONDAY)

describe('sandboxData', () => {
  it('demoNow는 base 날의 15:12다', () => {
    expect(now).toEqual(new Date(2026, 8, 14, 15, 12))
  })

  it('demoDate는 now 기준 날짜 차이와 시각으로 만든다(월말 넘김 포함)', () => {
    expect(demoDate(0, '18:00', now)).toEqual(new Date(2026, 8, 14, 18, 0))
    expect(demoDate(1, '10:00', now)).toEqual(new Date(2026, 8, 15, 10, 0))
    expect(demoDate(17, '09:30', now)).toEqual(new Date(2026, 9, 1, 9, 30))
  })

  it('시안 값 그대로다: 할 일 6개·일정 4개·원문 6조각', () => {
    expect(DEMO_TASKS.map((t) => t.title)).toEqual([
      '발표 자료 만들기', '헬스장 가기', '도서관 책 반납', '엄마 생신 선물 사기', '팀 회의', '기타 배워 보기',
    ])
    expect(DEMO_TASKS.map((t) => t.category)).toEqual(['WORK', 'HEALTH', 'STUDY', 'OTHER', 'WORK', 'HOBBY'])
    expect(DEMO_TASKS.map((t) => t.minutes)).toEqual([90, 60, 15, 30, 60, 30])
    expect(DEMO_EVENTS.map((e) => [e.id, e.summary, e.day, e.start, e.end, e.category, e.minutes])).toEqual([
      ['g1', '치과 정기 검진', 1, '15:00', '15:30', 'HEALTH', 30],
      ['g2', '동아리 정기 모임', 3, '19:00', '21:00', 'APPOINTMENT', 120],
      ['g3', '친구 결혼식', 5, '12:30', '14:00', 'APPOINTMENT', 90],
      ['g4', '영화 보기', 11, '20:00', '21:30', 'HOBBY', 90],
    ])
    expect(DEMO_DUMP_PARTS.map((p) => p.i)).toEqual([4, 0, 1, 3, 2, 5])
  })

  it('원문 조각을 빈칸으로 이어 붙인 글이 ① 예시 글이다', () => {
    expect(DEMO_DUMP_TEXT).toBe(
      '내일 오전 10시에 팀 회의가 있어서 오늘 6시까지 발표 자료 끝내야 함. 퇴근하고 7시 반에 헬스장 가기로 했고… '
      + '엄마 생신 선물은 금요일까지 사야 하는데 아직 못 골랐다. 아 맞다, 도서관 책 반납 오늘 9시까지! 언젠가 기타도 배워 보고 싶다.',
    )
  })
})

describe('sandboxAdapter', () => {
  it('할 일은 TaskRow·CalendarView·taskTabs가 읽는 서버 태스크 모양이다', () => {
    const tasks = demoTasks(now)
    expect(tasks[0]).toEqual({
      taskId: 1,
      title: '발표 자료 만들기',
      category: 'WORK',
      deadline: '2026-09-14T18:00:00',
      estimatedMinutes: 90,
      status: 'TODO',
      parentTaskId: null,
      routineId: null,
    })
    expect(tasks.map((t) => t.deadline)).toEqual([
      '2026-09-14T18:00:00', '2026-09-14T19:30:00', '2026-09-14T21:00:00',
      '2026-09-18T18:00:00', '2026-09-15T10:00:00', null,
    ])
  })

  it('"금요일까지" 할 일은 다가오는 금요일이다(오늘이 금요일이면 오늘)', () => {
    const giftOn = (base) => demoTasks(demoNow(base))[3].deadline
    expect(giftOn(new Date(2026, 8, 14))).toBe('2026-09-18T18:00:00')
    expect(giftOn(new Date(2026, 8, 17))).toBe('2026-09-18T18:00:00')
    expect(giftOn(new Date(2026, 8, 18))).toBe('2026-09-18T18:00:00')
    expect(giftOn(new Date(2026, 8, 19))).toBe('2026-09-25T18:00:00')
    expect(giftOn(new Date(2026, 11, 9))).toBe('2026-12-11T18:00:00')
  })

  it('일정은 CalendarView events 모양이다', () => {
    expect(demoEvents(now)[0]).toEqual({
      id: 'g1',
      summary: '치과 정기 검진',
      start: '2026-09-15T15:00:00',
      end: '2026-09-15T15:30:00',
      category: 'HEALTH',
      estimatedMinutes: 30,
    })
    expect(demoEvents(now)[3].start).toBe('2026-09-25T20:00:00')
  })

  it('궤도 점은 now와 같은 날 마감인 할 일만 OrbitLine items 모양으로 바꾼다', () => {
    expect(demoOrbitItems(demoTasks(now), now)).toEqual([
      { id: 1, title: '발표 자료 만들기', at: new Date(2026, 8, 14, 18, 0), minutes: 90, done: false },
      { id: 2, title: '헬스장 가기', at: new Date(2026, 8, 14, 19, 30), minutes: 60, done: false },
      { id: 3, title: '도서관 책 반납', at: new Date(2026, 8, 14, 21, 0), minutes: 15, done: false },
    ])
    const friday = demoNow(new Date(2026, 8, 18))
    expect(demoOrbitItems(demoTasks(friday), friday).map((item) => item.id)).toEqual([1, 2, 3, 4])
  })

  it('급한 순서(마감순, 언젠가는 끝)는 시안 ORDER와 같다', () => {
    expect(sortByDeadline(demoTasks(now)).map((t) => t.taskId - 1)).toEqual([0, 1, 2, 4, 3, 5])
  })

  it('demoSections는 백엔드 bucketOf와 같은 칸에 마감순으로 나눈다', () => {
    const ids = (list) => list.map((t) => t.taskId)
    const sections = demoSections(demoTasks(now), now)
    expect(Object.fromEntries(Object.entries(sections).map(([key, list]) => [key, ids(list)]))).toEqual({
      overdue: [], today: [1, 2, 3], tomorrow: [5], next7Days: [4], later: [], someday: [6], recentDone: [],
    })
  })

  it('demoSections 경계: 지난 마감은 overdue, 그날 끝·내일 끝·7일 뒤 끝까지가 각 칸이다', () => {
    const at = (taskId, deadline, status = 'TODO') => ({ taskId, title: `일${taskId}`, deadline, status })
    const sections = demoSections([
      at(1, '2026-09-21T23:59:00'),
      at(2, '2026-09-22T00:00:00'),
      at(3, '2026-09-14T15:11:00'),
      at(4, '2026-09-14T23:59:00'),
      at(5, '2026-09-15T23:59:00'),
      at(6, '2026-09-16T00:00:00'),
    ], now)
    expect(sections.overdue.map((t) => t.taskId)).toEqual([3])
    expect(sections.today.map((t) => t.taskId)).toEqual([4])
    expect(sections.tomorrow.map((t) => t.taskId)).toEqual([5])
    expect(sections.next7Days.map((t) => t.taskId)).toEqual([6, 1])
    expect(sections.later.map((t) => t.taskId)).toEqual([2])
  })

  it('demoSections: 끝낸 일도 제 칸에 남는다(목록에서 줄 그어 보인다) — recentDone은 늘 비어 있다', () => {
    const tasks = demoTasks(now).map((t) => (t.taskId === 2 ? { ...t, status: 'DONE' } : t))
    const sections = demoSections(tasks, now)
    expect(sections.today.map((t) => [t.taskId, t.status])).toEqual([[1, 'TODO'], [2, 'DONE'], [3, 'TODO']])
    expect(sections.recentDone).toEqual([])
    const early = demoSections([{ taskId: 9, title: '이미 끝낸 일', deadline: '2026-09-14T09:00:00', status: 'DONE' }], now)
    expect(early.overdue).toEqual([])
    expect(early.today.map((t) => t.taskId)).toEqual([9])
  })

  it('importedTask는 실제 가져오기처럼 마감 = 끝 시각, 카테고리·분을 지키고 gc 표시를 단다', () => {
    const event = demoEvents(now)[0]
    const task = importedTask(event, 7)
    expect(task).toEqual({
      taskId: 7,
      title: '치과 정기 검진',
      category: 'HEALTH',
      deadline: '2026-09-15T15:30:00',
      startTime: '2026-09-15T15:00:00',
      endTime: '2026-09-15T15:30:00',
      estimatedMinutes: 30,
      status: 'TODO',
      parentTaskId: null,
      routineId: null,
      gc: true,
    })
    expect(isEventImported(event, [task])).toBe(true)
    expect(isEventImported(demoEvents(now)[1], [task])).toBe(false)
  })
})
