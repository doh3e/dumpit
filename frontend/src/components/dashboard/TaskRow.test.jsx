// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TaskRow from './TaskRow'
import { CAT_DUOTONE } from '../../assets/pixel/icons.generated'
import { calcCompletionCoins } from '../../utils/taskRewards'

afterEach(cleanup)

const base = {
  taskId: 1,
  title: '보고서 쓰기',
  category: 'WORK',
  status: 'TODO',
  deadline: '2099-09-13T18:00:00',
  estimatedMinutes: 25,
  effectivePriority: 0.7,
  stickerCode: null,
}

const metaLine = (text) => screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === text)

function renderRow(props = {}) {
  const utils = render(<TaskRow task={base} dueText="오늘 18:00" onToggle={vi.fn()} onEdit={vi.fn()} {...props} />)
  return { ...utils, row: utils.container.firstElementChild }
}

describe('TaskRow', () => {
  it('체크는 "{제목} 완료" checkbox이고 (task, event)로 토글한다', () => {
    const onToggle = vi.fn()
    renderRow({ onToggle })
    const check = screen.getByRole('checkbox', { name: '보고서 쓰기 완료' })
    expect(check).toHaveAttribute('aria-checked', 'false')
    expect(check).toHaveClass('px-check', 'px-hit')
    fireEvent.click(check)
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle.mock.calls[0][0]).toBe(base)
    expect(onToggle.mock.calls[0][1]).toHaveProperty('type', 'click')
  })

  it('행은 여섯 칸이고 둘째 칸은 카테고리 아이콘 두 색이다', () => {
    const { row } = renderRow()
    expect(row).toHaveClass('task-row')
    expect(row.children).toHaveLength(6)
    const icon = row.children[1]
    expect(icon.tagName.toLowerCase()).toBe('svg')
    expect(icon).toHaveAttribute('width', '24')
    expect([...icon.querySelectorAll('path')].map((p) => p.getAttribute('fill')))
      .toEqual([CAT_DUOTONE.work.line, CAT_DUOTONE.work.fill])
  })

  it('아래 줄은 "카테고리 · n분 소요"이고 분이 없으면 카테고리만이다', () => {
    const { unmount } = renderRow()
    expect(metaLine('업무 · 25분 소요')).toHaveClass('text-sub')
    unmount()
    renderRow({ task: { ...base, estimatedMinutes: null } })
    expect(metaLine('업무')).toBeInTheDocument()
  })

  it('진행 중·마감 지남을 아래 줄 끝에 색으로 붙인다', () => {
    renderRow({ task: { ...base, status: 'IN_PROGRESS' }, overdue: true, dueText: '9/12(토) 09:00' })
    expect(metaLine('업무 · 25분 소요 · 진행 중 · 마감 지남')).toBeInTheDocument()
    expect(screen.getByText('진행 중')).toHaveClass('text-primary')
    expect(screen.getByText('마감 지남')).toHaveClass('text-danger')
    expect(screen.getByText('9/12(토) 09:00')).toHaveClass('font-dungeon', 'text-danger')
  })

  it('마감 시간은 둥근모이고 지나지 않았으면 위험색이 아니다', () => {
    renderRow()
    const due = screen.getByText('오늘 18:00')
    expect(due).toHaveClass('font-dungeon')
    expect(due).not.toHaveClass('text-danger')
  })

  it('루틴 태스크는 아래 줄에 루틴을 한 번 붙이고 레거시 ROUTINE 카테고리는 겹치지 않는다', () => {
    const { unmount } = renderRow({ task: { ...base, category: 'HEALTH', routineId: 5 } })
    expect(metaLine('건강 · 루틴 · 25분 소요')).toBeInTheDocument()
    unmount()
    renderRow({ task: { ...base, category: 'ROUTINE', routineId: 6, estimatedMinutes: null } })
    expect(metaLine('루틴')).toBeInTheDocument()
    expect(screen.getAllByText('루틴')).toHaveLength(1)
  })

  it('sourceLabel은 아래 줄에 "· 출처"로 붙는다', () => {
    renderRow({ sourceLabel: '구글 캘린더' })
    expect(metaLine('업무 · 25분 소요 · 구글 캘린더')).toBeInTheDocument()
  })

  it('코인은 이름 "완료하면 코인 n개"로 +n을 보인다', () => {
    renderRow()
    const n = calcCompletionCoins(base)
    const coin = screen.getByRole('img', { name: `완료하면 코인 ${n}개` })
    expect(coin).toHaveTextContent(`+${n}`)
    expect(coin.querySelector('svg')).toHaveAttribute('width', '24')
  })

  it('coins를 주면 그 값을 쓴다', () => {
    renderRow({ coins: 3 })
    expect(screen.getByRole('img', { name: '완료하면 코인 3개' })).toHaveTextContent('+3')
  })

  it('끝낸 행은 체크되고 실제 지급액 coinsGranted를 보인다', () => {
    renderRow({ task: { ...base, status: 'DONE', coinsGranted: 7 }, done: true })
    expect(screen.getByRole('checkbox', { name: '보고서 쓰기 완료' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('보고서 쓰기')).toHaveClass('line-through', 'text-sub')
    expect(screen.getByRole('img', { name: '받은 코인 7개' })).toHaveTextContent('+7')
  })

  it('코인이 0이면 코인 칸을 비운다', () => {
    const { row } = renderRow({ task: { ...base, parentTaskId: 9 } })
    expect(screen.queryByRole('img', { name: /코인/ })).not.toBeInTheDocument()
    expect(row.children).toHaveLength(6)
  })

  it('수정은 px-hit 버튼이고 onEdit이 없으면 칸만 남는다', () => {
    const onEdit = vi.fn()
    const { unmount } = renderRow({ onEdit })
    const edit = screen.getByRole('button', { name: '수정' })
    expect(edit).toHaveClass('px-hit')
    fireEvent.click(edit)
    expect(onEdit).toHaveBeenCalledWith(base)
    unmount()
    const { row } = renderRow({ onEdit: undefined })
    expect(screen.queryByRole('button', { name: '수정' })).not.toBeInTheDocument()
    expect(row.children).toHaveLength(6)
  })

  it('서브태스크는 들여쓰고 글자 기호 없이 "서브태스크"를 스크린리더에만 읽힌다', () => {
    const { row } = renderRow({ task: { ...base, parentTaskId: 9 } })
    expect(row).toHaveAttribute('data-sub')
    const prefix = screen.getByText('서브태스크')
    expect(prefix).toHaveClass('sr-only')
    expect(row.textContent).not.toMatch(/↳/)
  })

  it('스티커가 있으면 제목 뒤에 16px로 보인다', () => {
    renderRow({ task: { ...base, stickerCode: 'sticker.star' } })
    const sticker = screen.getByRole('img', { name: '별' })
    expect(sticker).toHaveAttribute('width', '16')
    expect(sticker).toHaveAttribute('height', '16')
  })

  it('제목은 갈무리 한 줄 말줄임이다', () => {
    renderRow()
    expect(screen.getByText('보고서 쓰기')).toHaveClass('font-galmuri', 'truncate')
  })
})
