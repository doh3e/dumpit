// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BigCheckButton, PixelCheckbox } from './PixelCheckbox'

afterEach(cleanup)

describe('PixelCheckbox', () => {
  it('role checkbox·aria-checked·px-hit', () => {
    const { rerender } = render(<PixelCheckbox checked={false} onChange={() => {}} label="장보기 완료" />)
    const box = screen.getByRole('checkbox', { name: '장보기 완료' })
    expect(box.getAttribute('aria-checked')).toBe('false')
    expect(box.classList.contains('px-hit')).toBe(true)
    expect(box.classList.contains('px-check')).toBe(true)
    rerender(<PixelCheckbox checked onChange={() => {}} label="장보기 완료" />)
    expect(box.getAttribute('aria-checked')).toBe('true')
  })

  it('누르면 onChange(!checked, event)', () => {
    const onChange = vi.fn()
    render(<PixelCheckbox checked={false} onChange={onChange} label="a" />)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0]).toBe(true)
    expect(onChange.mock.calls[0][1]).toBeTruthy()
  })

  it('비활성이면 onChange 없음', () => {
    const onChange = vi.fn()
    render(<PixelCheckbox checked={false} onChange={onChange} label="a" disabled />)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('BigCheckButton', () => {
  it('data-state 전환·그림 48·이름이 보이는 글자로 시작', () => {
    const { rerender, container } = render(<BigCheckButton label="지금 할 일" onClick={() => {}}>완료하기</BigCheckButton>)
    const btn = screen.getByRole('button', { name: '완료하기 지금 할 일' })
    const box = container.querySelector('.px-check-lg')
    expect(box.getAttribute('data-state')).toBe('rest')
    expect(box.parentElement).toBe(btn)
    expect(box.querySelector('svg').getAttribute('width')).toBe('48')
    expect(btn.textContent).toContain('완료하기')
    expect(btn.hasAttribute('aria-label')).toBe(false)
    rerender(<BigCheckButton label="지금 할 일" done onClick={() => {}}>완료하기</BigCheckButton>)
    expect(box.getAttribute('data-state')).toBe('done')
  })

  it('클릭·비활성', () => {
    const onClick = vi.fn()
    const { rerender } = render(<BigCheckButton label="x" onClick={onClick} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
    rerender(<BigCheckButton label="x" onClick={onClick} disabled />)
    fireEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
