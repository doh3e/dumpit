// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TaskListCard from './TaskListCard'

afterEach(cleanup)

const task = {
  taskId: 1,
  title: '보고서 쓰기',
  category: 'WORK',
  status: 'TODO',
  deadline: null,
  stickerCode: null,
}

const doneAt = new Date().toISOString()

const sections = {
  overdue: [],
  today: [task],
  tomorrow: [],
  next7Days: [],
  later: [],
  someday: [],
  recentDone: [
    { ...task, taskId: 2, title: '완료한 보고서', status: 'DONE', completedAt: doneAt, coinsGranted: 4 },
    { ...task, taskId: 3, title: '완료한 정리', status: 'DONE', completedAt: doneAt },
    { ...task, taskId: 4, title: '어제 끝낸 일', status: 'DONE', completedAt: '2020-01-01T09:00:00' },
  ],
}

const filterSections = {
  overdue: [{ ...task, taskId: 10, title: '기한 지난 일', deadline: '2026-09-12T09:00:00' }],
  today: [{ ...task, taskId: 11, title: '오늘 할 일', deadline: '2099-09-13T18:00:00' }],
  tomorrow: [{ ...task, taskId: 12, title: '내일 할 일', deadline: '2099-09-14T12:00:00' }],
  next7Days: [{ ...task, taskId: 13, title: '주중 할 일', deadline: '2099-09-16T12:00:00' }],
  later: [{ ...task, taskId: 14, title: '나중 할 일', deadline: '2099-09-30T12:00:00' }],
  someday: [{ ...task, taskId: 15, title: '언젠가 할 일' }],
  recentDone: [],
}

const ALL_TITLES = ['기한 지난 일', '오늘 할 일', '내일 할 일', '주중 할 일', '나중 할 일', '언젠가 할 일']

const renderCard = (props = {}) => render(
  <TaskListCard sections={sections} onToggle={vi.fn()} onEdit={vi.fn()} {...props} />,
)

const tab = (name) => screen.getByRole('button', { name, exact: true })
const rowTitles = () => screen.queryAllByRole('checkbox').map((c) => c.getAttribute('aria-label').replace(/ 완료$/, ''))

describe('TaskListCard', () => {
  it('탭 띠는 "할 일 날짜 필터"이고 선택 탭을 aria-pressed로 알린다', () => {
    renderCard()
    const group = screen.getByRole('group', { name: '할 일 날짜 필터' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['오늘', '내일', '일주일', '언젠가', '전부'])
    expect(tab('오늘')).toHaveAttribute('aria-pressed', 'true')
    expect(tab('내일')).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(tab('내일'))
    expect(tab('오늘')).toHaveAttribute('aria-pressed', 'false')
    expect(tab('내일')).toHaveAttribute('aria-pressed', 'true')
  })

  it('initialTab이 "all"이면 "전부" 탭이 눌린 채로 열리고 모든 행을 보인다', () => {
    renderCard({ sections: filterSections, initialTab: 'all' })
    expect(tab('전부')).toHaveAttribute('aria-pressed', 'true')
    expect(tab('오늘')).toHaveAttribute('aria-pressed', 'false')
    expect(rowTitles()).toEqual(ALL_TITLES)
  })

  it.each([['엉뚱한 값', 'nonsense'], ['빈 값', ''], ['null', null], ['객체 프로토타입 이름', 'constructor']])(
    'initialTab이 %s이면 "오늘" 탭으로 열린다',
    (_, initialTab) => {
      renderCard({ initialTab })
      expect(tab('오늘')).toHaveAttribute('aria-pressed', 'true')
      expect(tab('전부')).toHaveAttribute('aria-pressed', 'false')
    },
  )

  it('다섯 탭이 기존 구간 합산을 지키고 기한 초과는 모든 탭 맨 위에 마감 지남으로 온다', () => {
    renderCard({ sections: filterSections })
    const expectRows = (titles) => {
      expect(rowTitles()).toEqual(titles)
      for (const title of ALL_TITLES) {
        expect(screen.queryByText(title) !== null).toBe(titles.includes(title))
      }
    }

    expectRows(['기한 지난 일', '오늘 할 일'])
    expect(screen.getByText('마감 지남')).toHaveClass('text-danger')

    fireEvent.click(tab('내일'))
    expectRows(['기한 지난 일', '내일 할 일'])

    fireEvent.click(tab('일주일'))
    expectRows(['기한 지난 일', '오늘 할 일', '내일 할 일', '주중 할 일'])

    fireEvent.click(tab('언젠가'))
    expectRows(['기한 지난 일', '언젠가 할 일'])
    expect(screen.getByText('언젠가', { selector: '.font-dungeon' })).toBeInTheDocument()

    fireEvent.click(tab('전부'))
    expectRows(ALL_TITLES)
  })

  it('머리줄 h2는 "해야 할 일"과 지금 탭에 보이는 끝나지 않은 행 수다', () => {
    renderCard({ sections: filterSections })
    const heading = screen.getByRole('heading', { level: 2 })
    expect(heading).toHaveTextContent('해야 할 일')
    const count = within(heading).getByText('2')
    expect(count).toHaveClass('font-dungeon', 'text-sub')
    expect(heading).toHaveAccessibleName('해야 할 일 2')
    fireEvent.click(tab('전부'))
    expect(within(heading).getByText('6')).toBeInTheDocument()
    fireEvent.click(tab('일주일'))
    expect(within(heading).getByText('4')).toBeInTheDocument()
  })

  it('빈 탭에는 "이 칸엔 할 일이 없어요."를 보인다', () => {
    renderCard()
    expect(screen.queryByText('이 칸엔 할 일이 없어요.')).not.toBeInTheDocument()
    fireEvent.click(tab('언젠가'))
    expect(screen.getByText('이 칸엔 할 일이 없어요.')).toBeInTheDocument()
    expect(within(screen.getByRole('heading', { level: 2 })).getByText('0')).toBeInTheDocument()
  })

  it('"오늘 끝낸 일 2개 보기"는 aria-expanded로 오늘 끝낸 행을 펼친다', () => {
    const onToggle = vi.fn()
    renderCard({ onToggle })
    const more = screen.getByRole('button', { name: '오늘 끝낸 일 2개 보기' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('완료한 보고서')).not.toBeInTheDocument()

    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    const done = screen.getByRole('checkbox', { name: '완료한 보고서 완료' })
    expect(done).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('img', { name: '받은 코인 4개' })).toBeInTheDocument()
    expect(screen.queryByText('어제 끝낸 일')).not.toBeInTheDocument()
    fireEvent.click(done)
    expect(onToggle.mock.calls[0][0]).toBe(sections.recentDone[0])

    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('완료한 보고서')).not.toBeInTheDocument()
  })

  it('오늘 끝낸 일이 없으면 펼치기 버튼을 두지 않는다', () => {
    renderCard({ sections: { ...sections, recentDone: [] } })
    expect(screen.queryByRole('button', { name: /오늘 끝낸 일/ })).not.toBeInTheDocument()
  })

  it('actions를 머리줄 오른쪽 자리에 그린다', () => {
    renderCard({ actions: <button type="button">+ 태스크 추가</button> })
    const add = screen.getByRole('button', { name: '+ 태스크 추가' })
    expect(screen.getByRole('heading', { level: 2 }).parentElement).toContainElement(add)
  })

  it('체크·수정은 px-hit 44px 조작 영역이고 (task, event)·(task)로 부른다', () => {
    const onToggle = vi.fn()
    const onEdit = vi.fn()
    renderCard({ onToggle, onEdit })

    const check = screen.getByRole('checkbox', { name: '보고서 쓰기 완료' })
    expect(check).toHaveClass('px-hit')
    fireEvent.click(check)
    expect(onToggle.mock.calls[0][0]).toBe(task)
    expect(onToggle.mock.calls[0][1]).toHaveProperty('type', 'click')

    const edit = screen.getByRole('button', { name: '수정' })
    expect(edit).toHaveClass('px-hit')
    fireEvent.click(edit)
    expect(onEdit).toHaveBeenCalledWith(task)
    expect(screen.queryByRole('button', { name: '스티커 붙이기' })).not.toBeInTheDocument()
  })

  it('행 사이는 점선이고 첫 행엔 점선이 없으며 목록을 상자·스크롤로 감싸지 않는다', () => {
    const { container } = renderCard({ sections: filterSections })
    const rows = container.querySelectorAll('.task-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]).not.toHaveClass('px-dots')
    expect(rows[1]).toHaveClass('px-dots')
    expect(container.querySelector('[class*="max-h-"]')).toBeNull()
    expect(container.querySelector('[class*="overflow-y"]')).toBeNull()
    expect(container.querySelector('.surface-refined')).toBeNull()
  })

  it('루틴 태스크는 실제 카테고리와 루틴을 함께 보이고 일반 태스크는 루틴이 없다', () => {
    renderCard({
      sections: {
        ...sections,
        today: [
          { ...task, taskId: 21, title: '아침 운동', category: 'HEALTH', routineId: 5 },
          { ...task, taskId: 22, title: '일반 일' },
        ],
      },
    })
    expect(screen.getAllByText('건강')).toHaveLength(1)
    expect(screen.getAllByText('루틴')).toHaveLength(1)
  })

  it('now를 주면 마감 글자와 오늘 끝낸 일을 그 시각 기준으로 고른다', () => {
    const now = new Date(2026, 8, 14, 15, 12)
    renderCard({
      now,
      sections: {
        ...sections,
        today: [{ ...task, deadline: '2026-09-14T18:00:00' }],
        tomorrow: [{ ...task, taskId: 5, title: '내일 회의', deadline: '2026-09-15T10:00:00' }],
        recentDone: [{ ...task, taskId: 6, title: '그날 끝낸 일', status: 'DONE', completedAt: '2026-09-14T09:00:00' }],
      },
    })
    const dueOf = (title) => screen.getByRole('checkbox', { name: `${title} 완료` }).closest('.task-row').querySelector('.task-row-due')
    expect(dueOf('보고서 쓰기')).toHaveTextContent(/^오늘 18:00$/)
    fireEvent.click(tab('내일'))
    expect(dueOf('내일 회의')).toHaveTextContent(/^내일 10:00$/)
    expect(screen.getByRole('button', { name: '오늘 끝낸 일 1개 보기' })).toBeInTheDocument()
  })

  it('rowProps(task)가 돌려준 TaskRow props(코인·출처)를 행마다 넘긴다', () => {
    const rowProps = vi.fn((t) => ({ coins: 38, sourceLabel: t.taskId === 1 ? '구글 캘린더' : undefined }))
    renderCard({
      rowProps,
      sections: { ...sections, today: [task, { ...task, taskId: 7, title: '그냥 일' }] },
    })
    expect(screen.getAllByRole('img', { name: '완료하면 코인 38개' })).toHaveLength(2)
    const rowOf = (title) => screen.getByRole('checkbox', { name: `${title} 완료` }).closest('.task-row')
    expect(rowOf('보고서 쓰기')).toHaveTextContent('업무 · 구글 캘린더')
    expect(rowOf('그냥 일')).not.toHaveTextContent('구글 캘린더')
    expect(rowProps).toHaveBeenCalledWith(task)
  })

  it('레거시 ROUTINE 카테고리 루틴 태스크는 루틴을 한 번만 보인다', () => {
    renderCard({
      sections: { ...sections, today: [{ ...task, taskId: 23, title: '옛 루틴', category: 'ROUTINE', routineId: 6 }] },
    })
    expect(screen.getAllByText('루틴')).toHaveLength(1)
  })
})
