// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DayTitle from './DayTitle'

describe('DayTitle', () => {
  it('p.day-title > span.px-highlight 에 글자를 그린다', () => {
    const { container } = render(<DayTitle text="낮에 일하는 하루" />)
    const span = container.querySelector('p.day-title > span.px-highlight')
    expect(span).not.toBeNull()
    expect(span.textContent).toBe('낮에 일하는 하루')
  })
})
