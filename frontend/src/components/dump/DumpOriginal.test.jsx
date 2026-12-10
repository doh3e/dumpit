/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import cases from '../../../../backend/src/test/resources/dump-v2/dump-item-cases.json'
import { CAT_DUOTONE } from '../../assets/pixel/icons.generated'
import { toClientItems } from '../../utils/dumpItems'
import DumpOriginal from './DumpOriginal'

const { mock } = cases
const NOW = new Date(mock.now)
const ITEMS = toClientItems(mock.items, NOW)
const sentence = (n) => {
  const { start, end } = mock.segments.find((segment) => segment.n === n)
  return mock.text.slice(start, end)
}

function renderOriginal(props = {}) {
  return render(
    <DumpOriginal
      text={mock.text}
      segments={mock.segments}
      items={ITEMS}
      activeKey={null}
      dark={false}
      onRescue={() => {}}
      {...props}
    />,
  )
}

// 구제 단추 글자("항목으로")를 뺀 판 글
function plainText(container) {
  const box = container.querySelector('.dump-orig').cloneNode(true)
  box.querySelectorAll('button').forEach((button) => button.remove())
  return box.textContent
}

afterEach(cleanup)

describe('DumpOriginal', () => {
  it('문장_사이_줄바꿈을_보존한다', () => {
    const { container } = renderOriginal()
    expect(plainText(container)).toBe(mock.text)
    expect(mock.text).toContain('\n')
    expect(container.querySelector('.dump-orig')).toHaveClass('dump-orig')
  })

  it('펼친_항목의_근거_두_곳을_칠한다', () => {
    const { container } = renderOriginal({ activeKey: 'i1' })
    const marks = Array.from(container.querySelectorAll('.dump-hl'))
    expect(marks.map((mark) => mark.textContent)).toEqual([sentence(1), sentence(14)])
    marks.forEach((mark) => expect(mark.style.getPropertyValue('--c')).toBe(CAT_DUOTONE.work.line))
  })

  it('다크면_카테고리_연한색', () => {
    const { container } = renderOriginal({ activeKey: 'i7', dark: true })
    const marks = Array.from(container.querySelectorAll('.dump-hl'))
    expect(marks.map((mark) => mark.textContent)).toEqual([sentence(8)])
    expect(marks[0].style.getPropertyValue('--c')).toBe(CAT_DUOTONE.hobby.fill)
  })

  it('고른_항목이_없으면_칠하지_않는다', () => {
    const { container } = renderOriginal()
    expect(container.querySelector('.dump-hl')).toBeNull()
  })

  it('머리글_줄은_흐리지_않고_항목으로가_없다', () => {
    const { container } = renderOriginal()
    const dimmed = Array.from(container.querySelectorAll('.dump-nz')).map((span) => span.textContent)
    expect(dimmed).not.toContain(sentence(9))
    expect(dimmed).not.toContain(sentence(4))
    expect(screen.queryByRole('button', { name: `'${sentence(9)}' 항목으로` })).toBeNull()
  })

  it('잡담에만_항목으로', () => {
    const onRescue = vi.fn()
    const { container } = renderOriginal({ onRescue })
    const dimmed = Array.from(container.querySelectorAll('.dump-nz')).map((span) => span.textContent)
    expect(dimmed).toEqual([sentence(2), sentence(12)])

    const buttons = screen.getAllByRole('button')
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      `'${sentence(2)}' 항목으로`,
      `'${Array.from(sentence(12)).slice(0, 20).join('')}' 항목으로`,
    ])
    buttons.forEach((button) => {
      expect(button).toHaveClass('dump-rescue')
      expect(button).toHaveTextContent('항목으로')
      expect(button.previousElementSibling).toHaveClass('dump-nz')
    })

    fireEvent.click(buttons[0])
    expect(onRescue).toHaveBeenCalledWith(mock.segments.find((segment) => segment.n === 2))
  })

  it('이미_근거인_잡담에는_항목으로가_없다', () => {
    const rescued = {
      key: 'c1', kind: 'IDEA', sourceSegments: [2], selected: false, task: null,
      idea: { title: sentence(2), content: '', category: 'OTHER', parentKey: null },
    }
    renderOriginal({ items: [...ITEMS, rescued] })
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('항목을_고르면_판_안에서_첫_강조_문장까지_내리고_가리키기만으로는_내리지_않는다', () => {
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const top = this.classList.contains('dump-hl') ? 800 : 0
      return { top, bottom: top + 28, left: 0, right: 0, width: 0, height: 28, x: 0, y: top, toJSON() {} }
    })
    const { container, rerender } = renderOriginal()
    const column = container.querySelector('.dump-ocol')
    Object.defineProperty(column, 'scrollHeight', { configurable: true, value: 1200 })
    Object.defineProperty(column, 'clientHeight', { configurable: true, value: 300 })

    rerender(<DumpOriginal text={mock.text} segments={mock.segments} items={ITEMS} activeKey="i10" selectedKey={null} dark={false} onRescue={() => {}} />)
    expect(column.scrollTop).toBe(0)

    rerender(<DumpOriginal text={mock.text} segments={mock.segments} items={ITEMS} activeKey="i1" selectedKey="i1" dark={false} onRescue={() => {}} />)
    expect(column.scrollTop).toBe(800 - 24)
    rects.mockRestore()
  })

  it('이모지_뒤_위치도_맞는_글자를_칠한다', () => {
    const text = '😀 커피 마시기\n우유 사기'
    const segments = [
      { n: 1, start: 0, end: 9, label: 'NOISE', heading: false },
      { n: 2, start: 10, end: 15, label: 'TASK', heading: false },
    ]
    const items = toClientItems([{
      key: 'i1', kind: 'TASK', sourceSegments: [2], idea: null,
      task: { title: '우유 사기', description: '', deadline: null, estimatedMinutes: null, priorityScore: 0.5, category: 'CHORE' },
    }], NOW)
    const { container } = render(
      <DumpOriginal text={text} segments={segments} items={items} activeKey="i1" dark={false} onRescue={() => {}} />,
    )
    expect(container.querySelector('.dump-hl')).toHaveTextContent(/^우유 사기$/)
    expect(container.querySelector('.dump-nz')).toHaveTextContent(/^😀 커피 마시기$/)
    expect(screen.getByRole('button', { name: "'😀 커피 마시기' 항목으로" })).toBeInTheDocument()
    expect(plainText(container)).toBe(text)
  })
})
