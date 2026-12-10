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

  it('warn 구간은 1부터 양끝 포함으로 data-warn을 단다', () => {
    const { container } = render(<SegmentBar filled={8} warn={[9, 20]} label="a" />)
    expect(container.querySelectorAll('i[data-warn]').length).toBe(12)
    expect(container.querySelectorAll('i[data-on]').length).toBe(8)
    expect(container.querySelectorAll('i')[8].hasAttribute('data-warn')).toBe(true)
    expect(container.querySelectorAll('i')[7].hasAttribute('data-warn')).toBe(false)
  })

  it('blinkHead는 마지막 켠 칸에만 data-head를 단다', () => {
    const { container, rerender } = render(<SegmentBar filled={8} blinkHead label="a" />)
    const heads = container.querySelectorAll('i[data-head]')
    expect(heads.length).toBe(1)
    expect(heads[0]).toBe(container.querySelectorAll('i')[7])
    rerender(<SegmentBar filled={8} label="a" />)
    expect(container.querySelectorAll('i[data-head]').length).toBe(0)
    rerender(<SegmentBar filled={0} blinkHead label="a" />)
    expect(container.querySelectorAll('i[data-head]').length).toBe(0)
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
