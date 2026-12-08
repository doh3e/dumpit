// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import TabStrip from './TabStrip'

afterEach(cleanup)
const tabs = [{ id: 'a', label: '전체' }, { id: 'b', label: '오늘' }, { id: 'c', label: '완료' }]

describe('TabStrip', () => {
  it('선택 탭만 aria-pressed true, 모두 px-hit', () => {
    render(<TabStrip tabs={tabs} value="b" onChange={() => {}} label="목록 보기" />)
    const group = screen.getByRole('group', { name: '목록 보기' })
    expect(group.classList.contains('px-strip')).toBe(true)
    const buttons = screen.getAllByRole('button')
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    buttons.forEach((b) => {
      expect(b.classList.contains('px-hit')).toBe(true)
      expect(b.classList.contains('px-tab')).toBe(true)
    })
  })

  it('클릭하면 onChange(id)', () => {
    const onChange = vi.fn()
    render(<TabStrip tabs={tabs} value="a" onChange={onChange} label="x" />)
    fireEvent.click(screen.getByRole('button', { name: '완료' }))
    expect(onChange).toHaveBeenCalledWith('c')
  })

  it('좁은 폭에서 안에서 가로 스크롤한다', () => {
    render(<TabStrip tabs={tabs} value="a" onChange={() => {}} label="x" />)
    const group = screen.getByRole('group')
    expect(group.className).toContain('overflow-x-auto')
    expect(group.className).toContain('max-w-full')
    expect(screen.getAllByRole('button')[0].className).toContain('shrink-0')
  })
})
