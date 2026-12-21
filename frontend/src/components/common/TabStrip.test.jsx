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
    expect(group.querySelector('.px-strip')).not.toBeNull()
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

  it('스크롤러가 44px, 36px 띠는 그 안', () => {
    render(<TabStrip tabs={tabs} value="a" onChange={() => {}} label="x" />)
    const scroller = screen.getByRole('group')
    expect(scroller.className).toContain('px-scroll-x')
    expect(scroller.className).toContain('h-11')
    expect(scroller.className).toContain('max-w-full')
    const strip = scroller.querySelector('.px-strip')
    expect(strip.parentElement).toBe(scroller)
    expect(strip.className).toContain('w-max')
    expect(strip.className).toContain('shrink-0')
    expect(screen.getAllByRole('button')[0].className).toContain('shrink-0')
  })

  it('fit이면 띠가 스크롤러 폭에 맞춰 줄고(좁은 화면에서 탭이 줄을 바꾼다) 스크롤러는 띠만큼 자란다', () => {
    render(<TabStrip tabs={tabs} value="a" onChange={() => {}} label="x" fit />)
    const scroller = screen.getByRole('group')
    expect([...scroller.classList]).toEqual(expect.arrayContaining(['px-scroll-x', 'min-h-11']))
    expect(scroller.classList.contains('h-11')).toBe(false)
    const strip = scroller.querySelector('.px-strip')
    expect([...strip.classList]).toEqual(expect.arrayContaining(['px-strip-fill', 'flex-auto']))
    expect(strip.classList.contains('w-max')).toBe(false)
  })

  it('선택이 바뀌면 선택 탭을 보이는 곳으로 스크롤', () => {
    const spy = vi.fn()
    Element.prototype.scrollIntoView = spy
    const { rerender } = render(<TabStrip tabs={tabs} value="a" onChange={() => {}} label="x" />)
    expect(spy).not.toHaveBeenCalled()
    rerender(<TabStrip tabs={tabs} value="c" onChange={() => {}} label="x" />)
    expect(spy).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' })
    delete Element.prototype.scrollIntoView
  })
})
