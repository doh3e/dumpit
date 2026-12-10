/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import cases from '../../../../backend/src/test/resources/dump-v2/dump-item-cases.json'

const mocks = vi.hoisted(() => ({ announce: vi.fn() }))
vi.mock('../../utils/announce', () => ({ announce: mocks.announce }))

import { toClientItems } from '../../utils/dumpItems'
import DumpItemList from './DumpItemList'

const { mock } = cases
const NOW = new Date(mock.now)

let latest
let expandFromOutside
function Harness({
  initial = toClientItems(mock.items, NOW), expanded = null, error = null, onHover = () => {}, clock = () => NOW,
}) {
  const [items, setItems] = useState(initial)
  const [expandedKey, setExpandedKey] = useState(expanded)
  latest = items
  expandFromOutside = setExpandedKey
  return (
    <DumpItemList
      items={items}
      expandedKey={expandedKey}
      onExpand={setExpandedKey}
      onHover={onHover}
      onChange={(key, update) => setItems((current) => current.map((item) => (item.key === key ? update(item) : item)))}
      error={error}
      clock={clock}
    />
  )
}

// 행(.dump-it)은 그 행의 고르기 체크로 찾는다
const rowOf = (title) => screen.getByRole('checkbox', { name: `${title} 고르기` }).closest('.dump-it')
const itemOf = (key) => latest.find((item) => item.key === key)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  mocks.announce.mockReset()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('묶음 (나)', () => {
  it('머리글은_얇은_묶음줄_아이디어_3개', () => {
    render(<Harness />)
    const header = rowOf('여행 앱 아이디어')
    expect(header).toHaveClass('dump-gh')
    expect(within(header).getByText('아이디어 · 3개')).toHaveClass('dump-tag')
    expect(within(header).queryByRole('group', { name: '여행 앱 아이디어 종류' })).not.toBeInTheDocument()
    expect(within(header).getByRole('button', { name: '여행 앱 아이디어 묶음' })).toHaveAttribute('aria-expanded', 'true')
    expect(document.querySelectorAll('.dump-gh')).toHaveLength(1)
  })

  it('자식은_tree_연결선_컨테이너_안', () => {
    render(<Harness />)
    const header = rowOf('여행 앱 아이디어')
    const kids = header.nextElementSibling
    expect(kids).toHaveClass('dump-kids', 'dump-tree')
    const titles = Array.from(kids.children).map((row) => row.querySelector('.dump-ttl').textContent)
    expect(titles).toEqual(['동선을 지도에 자동으로 그리기', '친구와 경비 나눠 내기', '비 오는 날 대체 코스 추천'])
    expect(rowOf('모임 공지 초안 쓰기').parentElement).not.toHaveClass('dump-kids')
  })

  it('머리글_해제하면_자식이_뿌리로', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('checkbox', { name: '여행 앱 아이디어 고르기' }))
    expect(itemOf('i3').selected).toBe(false)
    expect(document.querySelector('.dump-tree')).toBeNull()
    expect(document.querySelector('.dump-gh')).toBeNull()
    const list = rowOf('여행 앱 아이디어').parentElement
    expect(rowOf('동선을 지도에 자동으로 그리기').parentElement).toBe(list)
  })

  it('머리글을_할일로_바꾸면_자식이_뿌리로', () => {
    render(<Harness expanded="i3" />)
    fireEvent.click(within(rowOf('여행 앱 아이디어')).getByRole('button', { name: '할 일' }))
    expect(itemOf('i3').kind).toBe('TASK')
    expect(document.querySelector('.dump-tree')).toBeNull()
  })

  it('접기는_자식을_숨기고_aria-expanded', () => {
    render(<Harness />)
    const toggle = screen.getByRole('button', { name: '여행 앱 아이디어 묶음' })
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('동선을 지도에 자동으로 그리기')).not.toBeInTheDocument()
    expect(document.querySelector('.dump-tree')).toBeNull()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('동선을 지도에 자동으로 그리기')).toBeInTheDocument()
  })

  it('접은_묶음이어도_펼친_자식은_보인다', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '여행 앱 아이디어 묶음' }))
    expect(screen.queryByText('친구와 경비 나눠 내기')).not.toBeInTheDocument()

    act(() => { expandFromOutside('i5') })
    expect(screen.getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('친구와 경비 나눠 내기')
  })

  it('깊이_3은_안쪽_묶음_컨테이너가_겹친다', () => {
    const items = toClientItems(mock.items, NOW).map((item) => (
      item.key === 'i5' ? { ...item, idea: { ...item.idea, parentKey: 'i4' } } : item
    ))
    render(<Harness initial={items} />)
    const inner = rowOf('동선을 지도에 자동으로 그리기')
    expect(inner).toHaveClass('dump-gh')
    expect(inner.parentElement).toHaveClass('dump-kids', 'dump-tree')
    expect(inner.nextElementSibling).toHaveClass('dump-kids', 'dump-tree')
    expect(rowOf('친구와 경비 나눠 내기').parentElement).toBe(inner.nextElementSibling)
  })
})

describe('행', () => {
  it('할일_접힘은_마감_분_카테고리', () => {
    render(<Harness />)
    const row = rowOf('엄마 생신 선물 사기')
    expect(row.querySelector('.dump-meta')).toHaveTextContent('12/12(토) 23:59 · 60분 · 기타')
    expect(within(row).getByText('12/12(토) 23:59')).toHaveClass('dump-due', 'font-dungeon')
    expect(within(row).getByRole('button', { name: '할 일' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('아이디어_접힘은_카테고리_내용', () => {
    render(<Harness />)
    const row = rowOf('개발 일지 블로그 연재')
    expect(row.querySelector('.dump-meta')).toHaveTextContent('취미 · 블로그에 개발 일지를 시리즈로 연재하기')
  })

  it('둘다_접힘은_두_줄', () => {
    render(<Harness />)
    const row = rowOf('모임 공지 초안 쓰기')
    const lines = row.querySelectorAll('.dump-bl')
    expect(lines).toHaveLength(2)
    expect(within(lines[0]).getByText('할 일')).toHaveClass('dump-tag')
    expect(lines[0]).toHaveTextContent('모임 공지 초안 쓰기')
    expect(lines[0]).toHaveTextContent('12/13(일) 23:59 · 20분')
    expect(within(lines[1]).getByText('아이디어')).toHaveClass('dump-tag')
    expect(lines[1]).toHaveTextContent('동아리 보드게임 모임')
    expect(lines[1]).toHaveTextContent('동아리에서 보드게임 모임 열기')
    expect(within(row).getByRole('button', { name: '둘 다' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('행을_누르면_그_항목만_펼치고_다시_누르면_접는다', () => {
    render(<Harness />)
    fireEvent.click(rowOf('회의 안건 정리하기').querySelector('.dump-ttl'))
    expect(screen.getByRole('textbox', { name: '할 일 제목' })).toHaveValue('회의 안건 정리하기')
    expect(rowOf('회의 안건 정리하기')).toHaveClass('is-sel')

    fireEvent.click(within(rowOf('엄마 생신 선물 사기')).getByRole('button', { name: '엄마 생신 선물 사기 편집' }))
    expect(screen.getAllByRole('textbox', { name: '할 일 제목' })).toHaveLength(1)
    expect(screen.getByRole('textbox', { name: '할 일 제목' })).toHaveValue('엄마 생신 선물 사기')

    const toggle = within(rowOf('엄마 생신 선물 사기')).getByRole('button', { name: '엄마 생신 선물 사기 편집' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(toggle)
    expect(screen.queryByRole('textbox', { name: '할 일 제목' })).not.toBeInTheDocument()
  })

  it('체크와_종류는_펼치지_않는다', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('checkbox', { name: '회의 안건 정리하기 고르기' }))
    fireEvent.click(within(rowOf('엄마 생신 선물 사기')).getByRole('button', { name: '아이디어' }))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(itemOf('i1').selected).toBe(false)
    expect(itemOf('i2').kind).toBe('IDEA')
  })

  it('가리키면_칠할_항목을_알린다', () => {
    const onHover = vi.fn()
    render(<Harness onHover={onHover} />)
    const row = rowOf('엄마 생신 선물 사기')
    fireEvent.mouseEnter(row)
    expect(onHover).toHaveBeenLastCalledWith('i2', 'mouse')
    fireEvent.mouseLeave(row)
    expect(onHover).toHaveBeenLastCalledWith(null, 'mouse')
    fireEvent.focus(screen.getByRole('checkbox', { name: '엄마 생신 선물 사기 고르기' }))
    expect(onHover).toHaveBeenLastCalledWith('i2', 'focus')
  })
})

describe('편집', () => {
  it('종류를_아이디어에서_할일로_바꾸면_알림과_마감_언젠가', () => {
    render(<Harness expanded="i10" />)
    const row = rowOf('개발 일지 블로그 연재')
    fireEvent.click(within(row).getByRole('button', { name: '할 일' }))

    const notice = '내용을 설명으로 옮겼어요. 마감은 비어 있어요.'
    expect(within(row).getByText(notice)).toHaveClass('dump-moved')
    expect(mocks.announce).toHaveBeenCalledWith(notice)
    expect(within(row).getByRole('button', { name: '언젠가' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(row).getByText('기한 없는 일로 만들어요.')).toBeInTheDocument()
    expect(within(row).getByRole('textbox', { name: '설명' })).toHaveValue('블로그에 개발 일지를 시리즈로 연재하기')
    expect(itemOf('i10')).toMatchObject({ kind: 'TASK', idea: null, task: { deadline: null, deadlineMode: 'NONE', category: 'HOBBY' } })

    fireEvent.change(within(row).getByRole('textbox', { name: '설명' }), { target: { value: '고침' } })
    expect(within(row).queryByText(notice)).not.toBeInTheDocument()
  })

  it('둘다로_바꾸면_두_묶음과_없는_쪽을_채웠다는_알림', () => {
    render(<Harness expanded="i2" />)
    const row = rowOf('엄마 생신 선물 사기')
    fireEvent.click(within(row).getByRole('button', { name: '둘 다' }))
    expect(within(row).getByText('없는 쪽 칸을 채웠어요.')).toBeInTheDocument()
    expect(within(row).getByRole('textbox', { name: '할 일 제목' })).toHaveValue('엄마 생신 선물 사기')
    expect(within(row).getByRole('textbox', { name: '아이디어 제목' })).toHaveValue('엄마 생신 선물 사기')
    expect(within(row).getByRole('group', { name: '할 일 카테고리' })).toBeInTheDocument()
    expect(within(row).getByRole('group', { name: '아이디어 카테고리' })).toBeInTheDocument()
    expect(within(row).queryByRole('group', { name: '카테고리' })).not.toBeInTheDocument()
  })

  it('종류_토글_이름에_항목_제목이_붙는다', () => {
    render(<Harness />)
    expect(screen.getByRole('group', { name: '회의 안건 정리하기 종류' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '모임 공지 초안 쓰기 종류' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '종류' })).not.toBeInTheDocument()
  })

  it('오류_칸에_초점을_옮기고_다른_칸을_고쳐도_다시_옮기지_않는다', () => {
    const error = { itemKey: 'i1', field: 'task.estimatedMinutes', message: '예상 시간은 1분부터 1,440분까지 입력할 수 있습니다.' }
    render(<Harness expanded="i1" error={error} />)
    const minutes = screen.getByRole('textbox', { name: '예상 시간' })
    expect(minutes).toHaveFocus()
    expect(minutes).toHaveAttribute('aria-invalid', 'true')

    const description = screen.getByRole('textbox', { name: '설명' })
    description.focus()
    fireEvent.change(description, { target: { value: '고침' } })
    expect(description).toHaveFocus()
  })

  it('카테고리_오류는_고른_칸에_초점', () => {
    const error = { itemKey: 'i1', field: 'task.category', message: '카테고리 값이 올바르지 않습니다.' }
    render(<Harness expanded="i1" error={error} />)
    expect(screen.getByRole('button', { name: '업무' })).toHaveFocus()
  })

  it('카테고리는_7칸_루틴_없음', () => {
    render(<Harness expanded="i1" />)
    const cells = within(screen.getByRole('group', { name: '카테고리' })).getAllByRole('button')
    expect(cells.map((cell) => cell.getAttribute('aria-label'))).toEqual(['업무', '학업', '약속', '집안일', '건강', '취미', '기타'])
    expect(cells[0]).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(cells[5])
    expect(itemOf('i1').task.category).toBe('HOBBY')
    expect(screen.getByText('취미', { selector: '.dump-cl' })).toBeInTheDocument()
  })

  it('마감_칸에_AI가_알아서가_없다', () => {
    render(<Harness expanded="i1" />)
    const modes = screen.getByRole('group', { name: '마감' })
    expect(within(modes).getAllByRole('button').map((button) => button.textContent)).toEqual(['오늘까지', '언젠가', '직접 입력'])
    expect(screen.queryByRole('button', { name: /AI가 알아서/ })).not.toBeInTheDocument()
    expect(within(modes).getByRole('button', { name: '직접 입력' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('마감 시간')).toHaveValue('2026-12-11T10:00')
  })

  it('오늘까지는_마감을_오늘_23시59분으로_바꾼다', () => {
    render(<Harness expanded="i2" />)
    fireEvent.click(screen.getByRole('button', { name: '오늘까지' }))
    expect(itemOf('i2').task).toMatchObject({ deadlineMode: 'TODAY', deadline: '2026-12-10T23:59:00' })
    expect(screen.getByText('오늘 밤 11시 59분 마감으로 만들어요.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '언젠가' }))
    expect(itemOf('i2').task).toMatchObject({ deadlineMode: 'NONE', deadline: null })
  })

  it('오늘까지는_흐름_시계의_오늘이다', () => {
    render(<Harness expanded="i2" clock={() => new Date(2026, 11, 20, 8, 0, 0)} />)
    fireEvent.click(screen.getByRole('button', { name: '오늘까지' }))
    expect(itemOf('i2').task.deadline).toBe('2026-12-20T23:59:00')
  })

  it('직접_입력한_마감과_예상_시간을_저장한다', () => {
    render(<Harness expanded="i1" />)
    fireEvent.change(screen.getByLabelText('마감 시간'), { target: { value: '2026-12-12T09:30' } })
    expect(itemOf('i1').task.deadline).toBe('2026-12-12T09:30:00')

    const minutes = screen.getByRole('textbox', { name: '예상 시간' })
    expect(minutes).toHaveValue('30')
    fireEvent.change(minutes, { target: { value: '4a5' } })
    expect(itemOf('i1').task.estimatedMinutes).toBe(45)
    fireEvent.change(minutes, { target: { value: '' } })
    expect(itemOf('i1').task.estimatedMinutes).toBeNull()
  })

  it('예상_시간은_서버_한도_1–1440분_안의_값만_남긴다', () => {
    render(<Harness expanded="i1" />)
    const minutes = screen.getByRole('textbox', { name: '예상 시간' })
    fireEvent.change(minutes, { target: { value: '0' } })
    expect(itemOf('i1').task.estimatedMinutes).toBeNull()
    expect(minutes).toHaveValue('')
    fireEvent.change(minutes, { target: { value: '2000' } })
    expect(itemOf('i1').task.estimatedMinutes).toBe(1440)
    expect(minutes).toHaveValue('1440')
  })

  it('머리글은_없음과_자손이_아닌_아이디어', () => {
    render(<Harness expanded="i3" />)
    const select = screen.getByRole('combobox', { name: '머리글' })
    const options = within(select).getAllByRole('option').map((option) => option.textContent)
    expect(options).toEqual(['없음', '동아리 보드게임 모임', '개발 일지 블로그 연재'])
    expect(select).toHaveValue('')

    act(() => { fireEvent.change(select, { target: { value: 'i10' } }) })
    expect(itemOf('i3').idea.parentKey).toBe('i10')
  })

  it('오류_항목은_그_칸_아래_alert', () => {
    const error = { itemKey: 'i8', field: 'task.deadline', message: '마감일시는 현재 시간 이후로 설정해야 합니다.' }
    render(<Harness expanded="i8" error={error} />)
    const row = rowOf('도서관 책 반납')
    const alert = within(row).getByRole('alert')
    expect(alert).toHaveTextContent(error.message)
    expect(alert.previousElementSibling).toContainElement(within(row).getByRole('group', { name: '마감' }))
  })
})
