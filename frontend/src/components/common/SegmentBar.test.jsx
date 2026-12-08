// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import SegmentBar from './SegmentBar'

afterEach(cleanup)

describe('SegmentBar', () => {
  it('filled=7이면 data-on 7개', () => {
    const { container } = render(<SegmentBar filled={7} label="AI 사용량 7/20" />)
    const bar = screen.getByRole('progressbar', { name: 'AI 사용량 7/20' })
    expect(bar.querySelectorAll('i').length).toBe(20)
    expect(container.querySelectorAll('i[data-on]').length).toBe(7)
    expect(bar.getAttribute('aria-valuenow')).toBe('7')
    expect(bar.getAttribute('aria-valuemax')).toBe('20')
  })

  it('범위를 넘으면 자른다', () => {
    const { container, rerender } = render(<SegmentBar filled={25} label="a" />)
    expect(container.querySelectorAll('i[data-on]').length).toBe(20)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('20')
    rerender(<SegmentBar filled={-3} label="a" />)
    expect(container.querySelectorAll('i[data-on]').length).toBe(0)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0')
  })
})
