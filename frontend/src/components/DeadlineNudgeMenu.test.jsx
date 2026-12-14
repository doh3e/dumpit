// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import DeadlineNudgeMenu from './DeadlineNudgeMenu'

afterEach(cleanup)

describe('DeadlineNudgeMenu', () => {
  it('급한 마감이 없으면 담백한 빈 상태 한 줄을 보인다', () => {
    render(
      <MemoryRouter>
        <DeadlineNudgeMenu nudges={[]} />
      </MemoryRouter>,
    )

    expect(screen.getByText('마감 임박')).toBeInTheDocument()
    expect(screen.getByText('24시간 이내')).toBeInTheDocument()
    expect(screen.getByText('급한 마감이 없어요')).toBeInTheDocument()
  })

  it('마감 목록을 카테고리 아이콘·남은 시간 색·마감 시각과 함께 바로 펼친다', () => {
    const onSelect = vi.fn()
    const now = Date.now()
    const nudges = [
      {
        taskId: 1,
        title: '세금 고지서 확인',
        category: 'CHORE',
        deadline: new Date(now - 2 * 3600_000).toISOString(),
        overdue: true,
      },
      {
        taskId: 2,
        title: '발표 자료 초안',
        category: 'WORK',
        deadline: new Date(now + 3 * 3600_000).toISOString(),
        overdue: false,
      },
    ]

    render(
      <MemoryRouter>
        <DeadlineNudgeMenu nudges={nudges} onSelect={onSelect} />
      </MemoryRouter>,
    )

    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute('href', '/dashboard')
    expect(links[0]).toHaveTextContent('세금 고지서 확인')
    expect(links[0].querySelector('.text-danger')).toBeInTheDocument()
    expect(links[0].querySelector('svg')).toBeInTheDocument()

    expect(links[1]).toHaveTextContent('발표 자료 초안')
    expect(links[1].querySelector('.text-warn')).toBeInTheDocument()

    fireEvent.click(links[0])
    expect(onSelect).toHaveBeenCalledTimes(1)
  })
})
