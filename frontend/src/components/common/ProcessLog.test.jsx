// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import ProcessLog from './ProcessLog'

afterEach(cleanup)

const steps = ['글을 읽는 중', '할 일을 나누는 중', '날짜를 맞추는 중']

describe('ProcessLog', () => {
  it('줄 수와 순서를 지킨다', () => {
    render(<ProcessLog steps={steps} filled={5} />)
    const items = screen.getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual(steps)
  })

  it('filled와 label을 막대에 넘긴다', () => {
    const { container } = render(<ProcessLog steps={steps} filled={7} />)
    const bar = screen.getByRole('progressbar', { name: '정리하는 중' })
    expect(bar.getAttribute('aria-valuenow')).toBe('7')
    expect(bar.getAttribute('aria-valuemax')).toBe('20')
    expect(container.querySelectorAll('i[data-on]').length).toBe(7)
  })

  it('label을 바꿀 수 있다', () => {
    render(<ProcessLog steps={[]} filled={0} label="나누는 중" />)
    expect(screen.getByRole('progressbar', { name: '나누는 중' })).toBeTruthy()
  })

  it('줄 앞 표시는 ::before 클래스로 그리고 글자로 넣지 않는다', () => {
    render(<ProcessLog steps={steps} filled={1} />)
    const li = screen.getAllByRole('listitem')[0]
    expect(li.className).toContain('before:text-primary')
    expect(li.className).toContain("before:content-['>_']")
    expect(li.textContent).toBe(steps[0])
  })

  it('live 기본값은 aria-live=polite', () => {
    render(<ProcessLog steps={steps} filled={1} />)
    expect(screen.getByRole('list').getAttribute('aria-live')).toBe('polite')
  })

  it('live=false면 aria-live를 달지 않는다', () => {
    render(<ProcessLog steps={steps} filled={1} live={false} />)
    expect(screen.getByRole('list').hasAttribute('aria-live')).toBe(false)
  })
})
