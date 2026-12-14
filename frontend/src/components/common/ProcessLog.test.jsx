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
    expect(li.className).toContain("before:content-['·_']")
    expect(li.className).not.toContain('>_')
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

  it('{text, tone} 줄: err는 경고 글자색, run은 보조색, 문자열은 그대로', () => {
    render(<ProcessLog steps={[{ text: '멈췄어요', tone: 'err' }, { text: '나누는 중', tone: 'run' }, '그냥']} filled={1} />)
    const [err, run, plain] = screen.getAllByRole('listitem')
    expect(err.textContent).toBe('멈췄어요')
    expect(err.className).toContain('log-err')
    expect(err.className).toContain('before:text-[color:var(--warn-text)]')
    expect(run.className).toContain('log-run')
    expect(run.className).toContain('text-sub')
    expect(plain.className).not.toMatch(/log-(err|run)/)
    expect(plain.className).toContain('before:text-primary')
  })

  it('top은 라벨 앞에 그려진다', () => {
    render(<ProcessLog steps={steps} filled={1} top={<div data-testid="top" />} />)
    const top = screen.getByTestId('top')
    const label = screen.getByText('정리하는 중', { selector: 'span' })
    expect(top.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('children은 로그 다음에 그려진다', () => {
    render(<ProcessLog steps={steps} filled={1}><button type="button">다시 시도</button></ProcessLog>)
    const list = screen.getByRole('list')
    const button = screen.getByRole('button', { name: '다시 시도' })
    expect(list.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(button.parentElement).toBe(list.parentElement)
  })

  it('warn·blinkHead를 막대로 넘긴다', () => {
    const { container } = render(<ProcessLog steps={[]} filled={8} warn={[9, 20]} blinkHead />)
    expect(container.querySelectorAll('i[data-warn]').length).toBe(12)
    expect(container.querySelectorAll('i[data-head]').length).toBe(1)
  })
})
